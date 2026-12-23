# Сборка Android APK для DEEP PROFILE (Capacitor)

Android-клиент DEEP PROFILE упакован на базе **Capacitor** (`@capacitor/core`, `@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/push-notifications`), разделяет единый backend-сервер, авторизацию, календарь, трекер, дневник привычек и ИИ-помощника с веб-версией и Telegram-ботом.

## Требования для сборки `.apk`
1. Node.js 20+
2. JDK 17+ (`java -version`)
3. Android SDK (`ANDROID_HOME`) + Android SDK Build-Tools / Platform 34+ (через Android Studio или `sdkmanager`)

## Подготовка и синхронизация проекта Android
Выполнено в репозитории через `capacitor.config.ts`:
```sh
npm install
npm run build
npx cap sync android
```

## Сборка Debug APK
```sh
cd android
./gradlew assembleDebug
```
На Windows PowerShell:
```powershell
cd android
.\gradlew.bat assembleDebug
```
Готовый отладочный файл появится по пути:
`android/app/build/outputs/apk/debug/app-debug.apk`

## Сборка подписанного Release APK (без хранения ключей в репозитории)
1. Создайте ключ подписи **вне** репозитория:
   ```sh
   keytool -genkey -v -keystore ~/deep-profile-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias deepprofile
   ```
2. Храните `keystore.properties` локально (в `.gitignore` уже исключены `*.keystore`, `*.jks`, `keystore.properties`, `.env`).
3. Соберите релизный APK:
   ```sh
   cd android
   ./gradlew assembleRelease
   ```

## Подключение к общему серверному ядру
- Для локального эмулятора Android укажите в приложении (`Настройки и данные` -> `Адрес серверного ядра`): `http://10.0.2.2:3001` (перенаправляет на `127.0.0.1:3001` хоста, при запуске сервера с `HOST=0.0.0.0`).
- Для реального смартфона используйте защищённый HTTPS-адрес вашего сервера DEEP PROFILE.
- Включает нативные локальные уведомления Android (`LocalNotifications`) и интеграцию с FCM (`PushNotifications`).
