# flaxpage ☁

A dreamy pastel profile page — animated clouds, glass card, sparkles, typewriter bio.

**Live once published:** `https://doreoplayz102.github.io/<repo-name>/`

## Publish on GitHub Pages

1. Create a new **public** repo on github.com (name it e.g. `flaxpage`).
2. Then:

```bash
git remote add origin https://github.com/Doreoplayz102/flaxpage.git
git push -u origin main
```

3. Repo → **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main` / `/(root)` → Save.
4. Your page goes live in ~1 minute at the URL above.

## Editing your content

- **Name / bio phrases / links** — edit directly in `index.html` and the
  `PHRASES` array at the top of `app.js`.

## Optional: run it locally with the C++ server

The site is fully static, but `local-server/server.cpp` is a tiny dependency-free
HTTP server (Winsock2) that also serves a real global view counter at `/api/views`.
Compile with any MinGW gcc:

```bash
cd local-server
g++ -std=c++17 -O2 -o flaxpage.exe server.cpp -lws2_32
./flaxpage.exe        # http://localhost:8080
```

On GitHub Pages the view counter quietly falls back to a per-browser count.
