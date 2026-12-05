# Coach — Android app shell

A thin [Capacitor](https://capacitorjs.com) app around the Training Coach web
app. It opens the coach full screen (from `server.url` in
`capacitor.config.json`) and adds what a browser can't do on plain http:

- **Screen stays on** during a workout: native `Screen` plugin
  (`android/app/src/main/java/.../ScreenPlugin.java`), called from
  `src/lib/ui/keepAwake.ts`.
- **Rest-over buzz** when the phone is locked or in another app: a scheduled
  local notification (`@capacitor/local-notifications`), from
  `src/lib/ui/restAlert.ts`.

Coach updates ship through the add-on as usual. The app only needs rebuilding
when something in this folder changes (new native feature, icon, URL).

If the coach can't be reached, `www/offline.html` shows instead (works only on
the home network until remote access is set up).

## Build (Windows)

One-time: JDK 21 and the Android SDK (`JAVA_HOME`, `ANDROID_HOME`), with the SDK
licenses accepted (`sdkmanager --licenses`).

```powershell
cd android-shell
npm install
npm run apk
```

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`.

## Signing

Debug builds are signed with the debug key in `%USERPROFILE%\.android\debug.keystore`
(made by the first build). Android only installs an update over the app when
it's signed with the same key, so keep a backup of that file. Losing it just
means uninstalling the app once before installing the new build.
