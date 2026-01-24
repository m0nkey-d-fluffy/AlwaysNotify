# AlwaysNotify

**AlwaysNotify** is a BetterDiscord plugin that enables the "Push Notification Inactive Timeout" setting to be set to **Immediate (0 seconds)**, forcing mobile notifications even when the Desktop client is active.

By default, Discord restricts this setting to a minimum of 1 minute. This plugin bypasses that restriction, ensuring you receive mobile push notifications the instant you step away from your computer or tab out, rather than waiting for a timer to expire.

## Features

* **Global Sync:** Unlike simple client-side scripts, this plugin sends a direct API request to Discord's servers. This ensures the "Immediate" setting is synced across **all** your desktop clients and web sessions.
* **UI Integration:** Injects a custom **"Immediate"** option into the native Discord dropdown menu in `User Settings > Notifications`.
* **React Fiber Patching:** Uses advanced DOM observation and React Fiber traversal to cleanly inject the option without breaking Discord's internal rendering or state.
* **Persistence:** Automatically re-applies the UI patch whenever you navigate to the settings menu.

## Installation

1.  Download the `AlwaysNotify.plugin.js` file.
2.  Open Discord and go to **User Settings** > **BetterDiscord** > **Plugins**.
3.  Click **Open Plugins Folder**.
4.  Drag and drop `AlwaysNotify.plugin.js` into the folder.
5.  Enable the plugin in the BetterDiscord plugins list.

## Usage

1.  Once enabled, the plugin will automatically attempt to set your global timeout to **0 seconds**.
2.  To verify or change the setting manually:
    * Go to **User Settings** > **Notifications**.
    * Scroll down to **"Push Notification Inactive Timeout"**.
    * You will see a new option labeled **"Immediate"**. Select it to enforce the 0-second timeout.

## How It Works

* **Global Setting:** The plugin utilises Discord's internal `TokenModule` to authenticate a specific `PATCH` request to the `/users/@me/settings-proto/1` endpoint. It sends a specific base64-encoded Protobuf string (`KgIyAA==`) that corresponds to a 0-second timeout.
* **UI Patching:** It uses a `MutationObserver` to detect when the specific dropdown menu is added to the DOM. Once detected, it traverses the React Fiber tree associated with that DOM element to modify the component's `options` prop, inserting the "Immediate" value directly into the render cycle.

## Disclaimer

This plugin utilises internal Discord APIs and Protobuf definitions. While safe to use, updates to Discord's internal structure may require this plugin to be updated to maintain functionality.

---

**Author:** m0nkey-d-fluffy
**Version:** 1.0.3
**Source:** [GitHub](https://github.com/m0nkey-d-fluffy/AlwaysNotify)
