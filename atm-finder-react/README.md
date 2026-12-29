# ATM Tracker

A starter ATM locator built with HTML, CSS, JavaScript, Leaflet, Firebase Authentication and Firebase Realtime Database.

## 1. Configure Firebase

1. Open Firebase Console and select project `atm-tracker-b4b2b`.
2. Open **Authentication → Sign-in method** and enable **Email/Password**.
3. Open **Realtime Database → Rules** and publish the contents of `database.rules.json`.
4. Open **Project settings → Your apps** and confirm the web config in `script.js` matches your project.

## 2. Create the first admin

New registrations are always assigned the `user` role. Do not add a public admin-registration option.

1. Run the app and create an account normally.
2. In Firebase Console, open **Realtime Database → Data**.
3. Find `users` → your account's Firebase Authentication UID.
4. Change that profile's `role` value from `user` to `admin`.
5. Sign out and sign in again. The Admin Tools panel should appear.

The UID is available in Firebase Console → Authentication → Users. Only a project owner/editor should perform this promotion. The rules prevent users from promoting themselves.

## 3. Run with VS Code

1. Extract the ZIP.
2. Open the `atm-tracker` folder in VS Code.
3. Install the **Live Server** extension if it is not already installed.
4. Right-click `index.html` → **Open with Live Server**.
5. Register or log in. The map and ATM data require an internet connection.

## 4. Add ATM locations

Only an admin can add ATM records. In the Admin Tools form, enter the name, bank, address, latitude, longitude and status. Right-click the map to fill the latitude and longitude fields.

## Database structure

- `users/{uid}`: name, email, role, createdAt
- `atms/{atmId}`: name, bank, address, latitude, longitude, status, createdAt, createdBy

## Security notes

- Firebase web API keys identify the Firebase project; they are not service-account secrets. Do not publish service-account JSON, private keys or other server credentials.
- The rules allow signed-in users to read ATM data and allow only users whose database profile role is `admin` to write ATM data.
- This starter has no edit/delete UI yet, although the rules allow admins to update/delete ATM records. Add explicit admin-only controls before using those operations.
- For a production app, consider App Check, stricter profile validation, server-side admin role management with custom claims, and abuse monitoring.
- Geolocation works on localhost or HTTPS and requires the visitor's permission.
