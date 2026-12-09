# Cláudia's Home Library

A small website for browsing and managing a home book collection. It runs entirely in the browser and is hosted free on GitHub Pages. Every book lives in one file, `catalogue.json`, so GitHub's history doubles as a backup.

## What is in this folder

| File | What it does |
|---|---|
| `index.html` | The page structure |
| `styles.css` | All of the design |
| `app.js` | All of the behaviour |
| `catalogue.json` | The books (this is the master copy) |
| `trivia.json` | Hand-written quiz questions for well-known books |

## Put it online

1. Create a free account at github.com.
2. Create a **new repository** (for example `library`). Set it to **Public**, because free Pages sites must be public.
3. Choose **Add file, then Upload files**, drag in all five files from this folder, and commit.
4. Open **Settings, then Pages**. Under Source choose **Deploy from a branch**, pick `main` and the `/ (root)` folder, then save.
5. After a minute or two the site is live at `https://YOUR-USERNAME.github.io/library/`.

Anyone with the address can browse, search, play the quiz and download a CSV backup.

## Let one person edit (the admin token)

Editing is switched on by a GitHub **token**. Only people you give it to can change the catalogue.

1. On GitHub open **Settings, then Developer settings, then Personal access tokens, then Fine-grained tokens, then Generate new token**.
2. Set an expiry (for example one year), choose **Only select repositories** and pick your library repository.
3. Under **Repository permissions** set **Contents** to **Read and write**. Leave everything else off.
4. Generate the token and copy it.
5. On the library site tap **Admin**, paste the token and tap **Sign in**.

Once signed in you can add books, edit details, delete books (the bin icon) and import a Goodreads export from the Analytics tab. The token is kept only in that browser. Tap **Sign out** to remove it. If a token is ever lost or shared by mistake, delete it on GitHub and make a new one.

Each save is a commit to `catalogue.json`, so you can see and undo any change under the repository's **History**.

## Good to know

- **Public data:** on a free account the repository and the book list are public.
- **Delay:** after a save, other people may take a minute or two to see the change, because GitHub Pages refreshes in the background. The signed-in admin always sees the latest.
- **One shared sign-in:** the token has no separate user names. Everyone who has it has the same access.
- **Backup:** the Analytics tab has a CSV download. The repository history is a second backup.
- **Fonts:** the page loads two free fonts from Google Fonts. Without them it falls back to system fonts.

## Trying it on your own computer

Browsers block local files from loading each other, so use a tiny local server from this folder:

```
python3 -m http.server 8000
```

then open http://localhost:8000. To test editing locally, tap **Admin** and enter your token and the repository as `username/library`.
