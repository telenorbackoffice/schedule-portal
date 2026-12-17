# Store schedule portal: Netlify deploy

## What is in this folder
- `public/` the website (index.html, logo.png)
- `netlify/functions/api.mjs` the backend. It saves the schedule and enforces one store per employee per date
- `netlify/lib/seed.mjs` your current schedule, loaded once on first open
- `netlify.toml`, `package.json` Netlify settings

## Deploy (about 5 minutes)
1. Put this folder in a GitHub repository (or GitLab/Bitbucket).
2. In Netlify: Add new site > Import an existing project > pick the repository. Leave the build command empty. Netlify reads netlify.toml.
3. Before the first deploy finishes, open Site configuration > Environment variables and add
   `PORTAL_PASSCODE` = the passcode JP and the back office will type to sign in. Then trigger a redeploy.
4. Open the site, enter the passcode.

Command-line alternative: `npm install`, then `npx netlify deploy --prod` (run `npx netlify login` first, and set PORTAL_PASSCODE in the site's environment variables).

Note: drag-and-drop deploys do not install the backend's dependency, so use Git or the CLI.

## Notes
- Everyone shares one passcode. Change it any time in Netlify and redeploy.
- Data lives in Netlify Blobs on your site. Use Export Excel for backups.
- Screens refresh about every 5 seconds.
- Two people saving in the same month at the same instant is the only case where one save could be overwritten.
