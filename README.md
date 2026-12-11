# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## Deploying with GitHub and Vercel

Vercel is configured to install dependencies with `npm ci`, run `npm run build`, and publish `dist`. The build also creates the Facilities & Repayment app under the public assets.

The static Vercel deployment serves only the frontend and does not run the SQLite database or authentication API. Use the included Node server (`npm run lan`) for server-backed sign-in, password management, and persisted application data. Review and replace the seeded employee names, contact details, and Facilities & Repayment data before using real employee or financial information.

To publish from this project directory:

1. After sanitizing the project data, create a GitHub repository. Use a private repository if access should be limited.
2. Initialize and push the project:

   ```powershell
   git init
   git add .
   git commit -m "Prepare FLi Pinnacle for deployment"
   git branch -M main
   git remote add origin https://github.com/<YOUR-ACCOUNT>/<YOUR-REPOSITORY>.git
   git push -u origin main
   ```

3. In Vercel, import that GitHub repository. Use this project directory as the Root Directory; Vercel will read `vercel.json` for the build and output settings. This static deployment does not include the server database or authentication service.
4. For server-backed use, run the Node service on a trusted host as described below. Use Node.js 22.13 or newer.

You can validate the production bundle locally with `npm run build`.

## Office Wi-Fi Speed File Drop

The file-drop service must run on an office computer; the static Vercel deployment cannot share files over a local Wi-Fi network. On the host computer, install the project dependencies and run:

```powershell
npm run lan
```

This builds the app and starts the file-drop server on port `4173`. Keep the terminal open. It prints the host computer's LAN address and an access code. Coworkers on the same office Wi-Fi should open that LAN address (not the Vercel URL), enter the code in the compact dashboard widget or header shortcut, and upload or download shared files. The server stores files and its access code under `data/file-drop/`, which is excluded from Git. The access code persists across restarts; remove `data/file-drop/access-code.txt` while the server is stopped to generate a replacement on the next launch.

The same Node server also hosts the app authentication API and SQLite database at `data/pinnacle.sqlite`. On a new database, all seeded employee accounts start with the temporary password `1234` and are required to change it at first sign-in. To choose another temporary password before the first start:

```powershell
$env:INITIAL_ACCOUNT_PASSWORD = "Choose-a-temporary-password"
npm run lan
```

Changing the environment variable later does not reset existing accounts. Passwords are stored as salted scrypt hashes; sessions use HttpOnly cookies. Existing browser-saved petty-cash (Dinithi only), month-end, Finance GPS, avatar-gender, and dashboard preferences are migrated into the server database when a signed-in user first opens the app. These records then follow the app between browsers using the same server. Database files are excluded from Git. Other module data that was only held in React memory is not yet persisted by this migration.

### Super User administration

To create the separate Super User account in a new or existing database, set `SUPERUSER_INITIAL_PASSWORD` before starting the Node server for the first time with that account. Use a unique password of 8–128 characters and keep it in your deployment environment or secret manager; do not put it in source control. For example:

```powershell
$env:SUPERUSER_INITIAL_PASSWORD = "Choose-a-unique-secret"
npm run lan
```

The account is created only if it does not already exist, and its initial password must be changed at first sign-in before other application features are available. Sign in with employee ID `superuser`, then use **Super User Administration** in the sidebar to reset an employee's password. Password resets revoke the employee's active sessions, require a password change at next sign-in, and are recorded in the database audit table. The Super User account is not listed as a staff directory employee. If the account already exists, changing this environment variable does not change its password; change it while signed in through the profile password form.

**My Profile & Health → Change Password** lets a signed-in user change their password by confirming the current password. The sign-in screen also supports email recovery codes: codes expire after 10 minutes, can be used once, and are limited to five attempts. Recovery is available only through the Node server (`npm run lan`); the static Vercel deployment does not provide the authentication or database API. To enable delivery, configure a Resend API key and a verified sender address before starting the server:

```powershell
$env:RESEND_API_KEY = "re_your_resend_api_key"
$env:EMAIL_FROM = "FLi Pinnacle <noreply@your-verified-domain.example>"
npm run lan
```

Recovery messages are sent only to the account's registered email address. Until these mail settings are configured, recovery requests remain enumeration-safe but no email is delivered; administrators can still reset passwords through Super User Administration.

If needed, choose a different port in PowerShell before starting:

```powershell
$env:FILE_DROP_PORT = "4174"
npm run lan
```

Allow Node.js through Windows Firewall only on the Private network profile and only for the selected port. The Wi-Fi router must allow devices to communicate with one another; guest Wi-Fi or client isolation can block sharing. Anyone with the access code can view, download, or remove shared files, so only use it on a trusted private network and do not share sensitive financial or personal data. This service uses plain HTTP on the LAN and is not an authenticated or encrypted substitute for a production file-sharing backend.

## Bubble Staff Directory

The directory is implemented in `src/features/staff-directory/` and is available from the app sidebar after sign-in. A compact bubble version is also included on the dashboard; bubbles float and bounce within the widget while avoiding one another. Bubble size defaults to designation hierarchy, with larger bubbles for more senior roles; the full directory also lets users size bubbles by tenure, KPI completion, or activity. Use **Customize** to hide/show or reorder the widget. Existing dashboard preferences are upgraded automatically to include it. It uses the existing employee list and messenger, and bubbles use each employee's current profile photo. Profile photo edits continue to follow the app's existing approval flow.

## Profile Avatars

The supplied staff portraits are bundled under `public/avatars/profiles/` and mapped to profiles by the matching filename (including `thamasha.jpg` for Thamasha Hansi and `danushka.jpg` for Dhanushka Chamod). A user's uploaded profile photo takes precedence; profiles without a supplied portrait use the selected female/male illustration, or a neutral illustration until gender is explicitly selected in **My Profile & Health**. Gender is never inferred from names; selected avatar gender preferences are stored in the server database and cached locally. All images are served locally with no external image service.

The app's sign-in is server-authenticated when served through `npm run lan`, but the chat module remains client-side: chat messages are held in React state. There is no chat database, WebSocket service, durable conversation history, live presence, delivery/read receipts, or chat file-upload/notification backend. Therefore, directory chat role-gated actions are still UX controls and must not be treated as server-enforced authorization or used for sensitive communications.

Before production use, add server-enforced authorization for remaining modules, migrate their transient React state as required, then persist conversations and messages and provide an authenticated real-time transport. Validate the following with two separate authenticated users when that backend exists:

- Send and receive a direct message in real time; verify the same conversation history after reload.
- Send a message while the recipient is offline, then sign in as that recipient and verify unread delivery.
- Verify staff cannot assign tasks, HODs can only act within their reporting tree, and Super Users follow the configured history policy.
- Verify presence, unread counts, leave notices, and privacy behavior from the server rather than trusting browser-supplied roles or employee IDs.

## Finance Department 1414 GPS

The attached Finance Department 1414 GPS module is available from the sidebar as **1414 GPS & Strategy Compliance**. It includes the executive dashboard, editable activity register, member workplans, and CSV reports/import. The dashboard widget **Priority-Wise Progress & Activity Status Breakdown** summarizes progress and activity statuses by priority; users can hide, show, or reorder it under **Customize**. Existing version 1 dashboard preferences are migrated once to include the new widget. GPS activity data and manager notes are saved in browser local storage (`fli-finance-gps-activities-v1` and `fli-finance-gps-notes-v1`); they are not synchronized across browsers or devices. No database migration or new package installation is required.

## CollectionPulse Analytics

CollectionPulse is available from the **Finance Operations** sidebar. It imports `.xlsx`, `.xls`, and `.csv` due/collection reports, analyzes branch collection ratios and arrears, and provides branch-level details, risk classifications, charts, and executive suggestions. Its dashboard summary shows collected/due amounts, collection ratio, arrears, and branch risk counts. Use **Customize** to hide/show or reorder the summary widget. Reports are saved in browser storage under the signed-in account; they are not uploaded to the server or shared between accounts, browsers, or devices. The sample data file from the source archive is not bundled.

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
