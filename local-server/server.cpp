// flaxpage — tiny dependency-free HTTP server (Winsock2, C++17)
// Serves files from ./public and exposes a small JSON API.
//
//   GET  /                -> static files from ./public
//   GET  /api/views       -> {"views": <n>} and increments the counter
//   GET  /api/views?peek=1 -> same but does not increment
//   POST /api/greet       -> {"ok": true, "msg": "..."}  (demo endpoint)
//
// Build:  g++ -std=c++17 -O2 -o flaxpage.exe server.cpp -lws2_32
// Run:    flaxpage.exe [port]     (default 8080)

#include <winsock2.h>
#include <ws2tcpip.h>

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#pragma comment(lib, "ws2_32.lib")

namespace {

constexpr const char* WEB_ROOT = "public";
constexpr const char* VIEW_FILE = "views.dat";
constexpr int DEFAULT_PORT = 8080;

std::string to_lower(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(),
                   [](unsigned char c) { return std::tolower(c); });
    return s;
}

bool ends_with(const std::string& s, const std::string& suffix) {
    return s.size() >= suffix.size() &&
           s.compare(s.size() - suffix.size(), suffix.size(), suffix) == 0;
}

std::string mime_type(const std::string& path) {
    if (ends_with(path, ".html") || ends_with(path, ".htm")) return "text/html; charset=utf-8";
    if (ends_with(path, ".css"))  return "text/css; charset=utf-8";
    if (ends_with(path, ".js"))   return "text/javascript; charset=utf-8";
    if (ends_with(path, ".json")) return "application/json";
    if (ends_with(path, ".svg"))  return "image/svg+xml";
    if (ends_with(path, ".png"))  return "image/png";
    if (ends_with(path, ".jpg") || ends_with(path, ".jpeg")) return "image/jpeg";
    if (ends_with(path, ".webp")) return "image/webp";
    if (ends_with(path, ".ico"))  return "image/x-icon";
    if (ends_with(path, ".mp3"))  return "audio/mpeg";
    if (ends_with(path, ".ogg"))  return "audio/ogg";
    if (ends_with(path, ".woff2"))return "font/woff2";
    return "application/octet-stream";
}

// URL-decode a percent-encoded string (also turns '+' into space).
std::string url_decode(const std::string& in) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        if (in[i] == '%' && i + 2 < in.size() &&
            std::isxdigit(static_cast<unsigned char>(in[i + 1])) &&
            std::isxdigit(static_cast<unsigned char>(in[i + 2]))) {
            out += static_cast<char>(std::strtol(in.substr(i + 1, 2).c_str(), nullptr, 16));
            i += 2;
        } else if (in[i] == '+') {
            out += ' ';
        } else {
            out += in[i];
        }
    }
    return out;
}

// Reject anything that tries to escape the web root ("..\", "..%", null bytes).
bool path_is_safe(const std::string& path) {
    if (path.empty()) return false;
    if (path.find('\0') != std::string::npos) return false;
    if (path.find("..") != std::string::npos) return false;
    if (path.front() == '/' || path.front() == '\\') return false;  // resolved below
    for (char c : path)
        if (static_cast<unsigned char>(c) < 0x20) return false;
    return true;
}

// The view counter lives in a single file so it survives restarts.
long long read_views() {
    std::ifstream f(VIEW_FILE);
    long long v = 0;
    if (f) f >> v;
    return v;
}

void write_views(long long v) {
    std::ofstream f(VIEW_FILE, std::ios::trunc);
    f << v;
}

bool read_file(const std::string& path, std::string& out) {
    std::ifstream f(path, std::ios::binary);
    if (!f) return false;
    std::ostringstream ss;
    ss << f.rdbuf();
    out = ss.str();
    return true;
}

void send_all(SOCKET s, const std::string& data) {
    int sent = 0;
    while (sent < static_cast<int>(data.size())) {
        int n = ::send(s, data.data() + sent,
                       static_cast<int>(data.size() - sent), 0);
        if (n == SOCKET_ERROR) return;
        sent += n;
    }
}

void send_response(SOCKET s, int status, const std::string& content_type,
                   const std::string& body, bool head_only = false) {
    const char* status_text =
        status == 200 ? "OK" :
        status == 201 ? "Created" :
        status == 204 ? "No Content" :
        status == 400 ? "Bad Request" :
        status == 404 ? "Not Found" :
        status == 405 ? "Method Not Allowed" : "Internal Server Error";

    std::ostringstream header;
    header << "HTTP/1.1 " << status << " " << status_text << "\r\n"
           << "Content-Type: " << content_type << "\r\n"
           << "Content-Length: " << body.size() << "\r\n"
           << "Access-Control-Allow-Origin: *\r\n"
           << "Cache-Control: no-cache\r\n"
           << "Connection: close\r\n\r\n";
    send_all(s, head_only ? header.str() : header.str() + body);
}

struct Request {
    std::string method;   // GET / POST / HEAD
    std::string target;   // raw request target
    std::string path;     // decoded path without query
    std::string query;    // raw query string
    std::string body;
};

bool parse_request(SOCKET s, Request& req) {
    std::string raw;
    char buf[4096];
    while (raw.find("\r\n\r\n") == std::string::npos && raw.size() < 64 * 1024) {
        int n = ::recv(s, buf, sizeof(buf), 0);
        if (n <= 0) return false;
        raw.append(buf, buf + n);
    }

    std::istringstream lines(raw);
    std::string request_line;
    std::getline(lines, request_line);
    if (!request_line.empty() && request_line.back() == '\r')
        request_line.pop_back();

    size_t content_length = 0;
    std::string line;
    while (std::getline(lines, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) break;
        const std::string key = "content-length:";
        if (to_lower(line).rfind(key, 0) == 0)
            content_length = std::strtoull(line.c_str() + key.size(), nullptr, 10);
    }

    std::istringstream rl(request_line);
    rl >> req.method >> req.target;

    const size_t q = req.target.find('?');
    if (q == std::string::npos) {
        req.path = url_decode(req.target);
    } else {
        req.path = url_decode(req.target.substr(0, q));
        req.query = req.target.substr(q + 1);
    }

    // Read any body announced by Content-Length.
    size_t header_end = raw.find("\r\n\r\n") + 4;
    req.body = raw.substr(header_end);
    while (req.body.size() < content_length && req.body.size() < 1024 * 1024) {
        int n = ::recv(s, buf, sizeof(buf), 0);
        if (n <= 0) break;
        req.body.append(buf, buf + n);
    }
    req.body.resize(std::min<size_t>(req.body.size(), content_length));
    return !req.method.empty() && !req.target.empty();
}

bool query_has(const std::string& query, const char* key) {
    std::string needle = std::string(key) + "=";
    size_t pos = 0;
    while ((pos = query.find(key, pos)) != std::string::npos) {
        if (pos == 0 || query[pos - 1] == '&') {
            size_t eq = pos + std::strlen(key);
            if (eq < query.size() && query[eq] == '=') return true;
        }
        ++pos;
    }
    return false;
}

// ------------------------------------------------------------------ routes

void handle_api(SOCKET s, const Request& req) {
    if (req.path == "/api/views") {
        if (req.method != "GET") {
            send_response(s, 405, "application/json", R"({"error":"method not allowed"})");
            return;
        }
        long long views = read_views();
        if (!query_has(req.query, "peek")) write_views(++views);
        send_response(s, 200, "application/json",
                      "{\"views\":" + std::to_string(views) + "}");
        return;
    }

    if (req.path == "/api/greet") {
        if (req.method != "POST") {
            send_response(s, 405, "application/json", R"({"error":"method not allowed"})");
            return;
        }
        // Tiny JSON-free echo: respond with how many bytes arrived.
        std::string msg = "received " + std::to_string(req.body.size()) + " bytes";
        send_response(s, 201, "application/json",
                      "{\"ok\":true,\"msg\":\"" + msg + "\"}");
        return;
    }

    send_response(s, 404, "application/json", R"({"error":"not found"})");
}

void handle_static(SOCKET s, const Request& req) {
    if (req.method != "GET" && req.method != "HEAD") {
        send_response(s, 405, "text/plain", "method not allowed");
        return;
    }

    std::string rel = req.path == "/" ? "index.html" : req.path.substr(1);
    if (!path_is_safe(rel)) {
        send_response(s, 400, "text/plain", "bad request");
        return;
    }

    std::string body;
    if (read_file(std::string(WEB_ROOT) + "/" + rel, body)) {
        send_response(s, 200, mime_type(to_lower(rel)), body, req.method == "HEAD");
        return;
    }

    // Pretty-URL fallback: /foo -> foo.html
    if (read_file(std::string(WEB_ROOT) + "/" + rel + ".html", body)) {
        send_response(s, 200, "text/html; charset=utf-8", body, req.method == "HEAD");
        return;
    }

    send_response(s, 404, "text/html; charset=utf-8",
                  "<h1 style=\"font-family:sans-serif\">404 — lost in the clouds</h1>",
                  req.method == "HEAD");
}

void handle_client(SOCKET client) {
    Request req;
    if (parse_request(client, req)) {
        if (req.path.rfind("/api/", 0) == 0)
            handle_api(client, req);
        else
            handle_static(client, req);
    }
    ::closesocket(client);
}

}  // namespace

int main(int argc, char** argv) {
    int port = DEFAULT_PORT;
    if (argc > 1) port = std::atoi(argv[1]);

    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        std::cerr << "WSAStartup failed\n";
        return 1;
    }

    SOCKET listener = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listener == INVALID_SOCKET) {
        std::cerr << "socket() failed\n";
        return 1;
    }

    BOOL reuse = TRUE;
    ::setsockopt(listener, SOL_SOCKET, SO_REUSEADDR,
                 reinterpret_cast<const char*>(&reuse), sizeof(reuse));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(static_cast<u_short>(port));

    if (::bind(listener, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR) {
        std::cerr << "bind() failed on port " << port << "\n";
        return 1;
    }
    if (::listen(listener, SOMAXCONN) == SOCKET_ERROR) {
        std::cerr << "listen() failed\n";
        return 1;
    }

    std::cout << "flaxpage listening on http://localhost:" << port << "\n";

    while (true) {
        SOCKET client = ::accept(listener, nullptr, nullptr);
        if (client == INVALID_SOCKET) continue;
        std::thread(handle_client, client).detach();
    }

    ::closesocket(listener);
    WSACleanup();
    return 0;
}
