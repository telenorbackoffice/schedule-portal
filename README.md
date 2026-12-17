# Store schedule portal: Netlify deploy

## What is in this folder
- `public/` the website (index.html, logo.png, animations)
- `netlify/functions/api.mjs` the backend. It saves the schedule and enforces one store per employee per date
- `netlify/lib/seed.mjs` the starting schedule, loaded once on first open
- `netlify.toml`, `package.json` Netlify settings

## Access
There is NO login. Anyone who has the site address can open the portal and change the schedule and employee list. Only share the link with people who should have that access.

## Deploy
1. Put the contents of this folder in a private GitHub repository, so `netlify.toml` sits at the top level.
2. In Netlify: Add new project > Import a Git repository > GitHub > pick the repository. Leave the build command empty.
3. Deploy, then open the site address.

Do not use drag-and-drop deploys. The backend needs its dependency installed.

## Notes
- Data lives in Netlify Blobs on your site. Use Export Excel for backups.
- Screens refresh about every 5 seconds.
- Two people saving in the same month at the same instant is the only case where one save could be overwritten.
