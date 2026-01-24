/**
 * @name AlwaysNotify
 * @author m0nkey-d-fluffy
 * @description BetterDiscord Plugin to Enable Push Notification Inactive Timeout to be set to "Immediate" (0s), forcing mobile notifications even when the Desktop client is active.
 * @version 1.0.3
 * @website https://github.com/m0nkey-d-fluffy
 * @source https://github.com/m0nkey-d-fluffy/AlwaysNotify/blob/main/AlwaysNotify.plugin.js
 * @updateUrl https://raw.githubusercontent.com/m0nkey-d-fluffy/AlwaysNotify/main/AlwaysNotify.plugin.js
 */

module.exports = class AlwaysNotify {
    constructor(meta) {
        this.meta = meta;

        // --- Protobuf Definitions ---
        // These base64-encoded protobuf strings are what Discord uses internally
        this.PROTO_STRING_IMMEDIATE = "KgIyAA=="; // 0 seconds - Enables immediate notifications
        this.PROTO_STRING_1_MINUTE = "KgQyAgh8"; // 60 seconds - Standard Discord default

        // --- Module Definitions ---
        // Get Discord's internal modules for communication and authentication
        this.Dispatcher = BdApi.Webpack.Stores?.FluxDispatcher
            || BdApi.Webpack.getModule(m => m?._actionHandlers && m?.dispatch && m?.subscribe, { searchExports: true })
            || BdApi.Webpack.getByKeys("dispatch", "subscribe", "register");
        this.TokenModule = BdApi.Webpack.getModule(m => m?.getToken, { searchExports: true })
            || BdApi.Webpack.getByKeys("getToken");

        // --- State Management ---
        this.patchCancel = null;       // Holds the dispatcher patch cancellation function
        this.isChanging = false;        // Flag to prevent recursive updates
        this.observer = null;           // MutationObserver for watching DOM changes
        this.prePatchInterval = null;  // Interval for periodic pre-patching
    }

    /**
     * Sends the API request to Discord's servers to set the push notification timeout
     * This updates the setting globally across all devices
     * 
     * @param {number} value - The timeout value in seconds (0 for immediate)
     * @param {string} protoString - The base64-encoded protobuf string
     * @param {string} toastMessage - Optional message to show to the user
     * @param {string} toastType - Type of toast notification (success, error, info)
     */
    async setAfkTimeout(value, protoString, toastMessage, toastType) {
        if (!this.TokenModule) {
             console.error("[AlwaysNotify] CRITICAL: Could not find TokenModule.");
             BdApi.UI.showToast("AlwaysNotify Error: Plugin is out of date.", { type: "error" });
            return;
        }

        try {
            const token = typeof this.TokenModule.getToken === 'function'
                ? this.TokenModule.getToken()
                : this.TokenModule.token;
            if (!token) {
                console.error("[AlwaysNotify] CRITICAL: Token was null.");
                throw new Error("Token was null");
            }

            // Send the PATCH request to Discord's settings API
            const response = await fetch("https://discord.com/api/v9/users/@me/settings-proto/1", {
                method: "PATCH",
                headers: { "Authorization": token, "Content-Type": "application/json" },
                body: JSON.stringify({ settings: protoString })
            });

            if (!response.ok) {
                console.error("[AlwaysNotify] API request failed:", response.status, await response.text());
                throw new Error(`API request failed: ${response.status}`);
            }

            console.log("[AlwaysNotify] Successfully set timeout to", value, "seconds globally");

        } catch (e) {
            console.error("[AlwaysNotify] Failed to send fetch request:", e);
            if (toastMessage) BdApi.UI.showToast("AlwaysNotify Error: Could not set setting globally.", { type: "error" });
            return;
        }

        // Show success message to user if provided
        if (toastMessage) {
            BdApi.UI.showToast(toastMessage, { type: toastType });
        }
    }

    /**
     * Listens for Discord's settings update events
     * This allows us to log user changes and prevent conflicts with our updates
     * 
     * @param {object} action - The Redux action being dispatched
     */
    onDispatch(action) {
        // Ignore if we're currently making a change to prevent recursion
        if (this.isChanging) return;

        // Only process user settings updates
        if (action.type !== "USER_SETTINGS_PROTO_UPDATE" || !action.settings) {
            return;
        }

        if (action.settings.proto) {
            try {
                const timeoutValue = action.settings.proto.voiceAndVideo?.afkTimeout?.value;
                
                // If user manually selected Immediate, Discord handles the API call
                if (timeoutValue === 0) {
                    console.log(`[AlwaysNotify] User selected 'Immediate'. Discord will handle the API call.`);
                    return;
                }
                
                // Log other timeout selections for debugging
                if (timeoutValue !== undefined) {
                    console.log(`[AlwaysNotify] User selected timeout: ${timeoutValue}s.`);
                }
            } catch (e) { 
                console.error("[AlwaysNotify] Error in onDispatch:", e);
            }
        }
        
        return;
    }

    /**
     * Pre-patches Discord's options array to include the "Immediate" option
     * This walks the React component tree to find the timeout dropdown options
     * and adds our custom "Immediate" (0 seconds) option if it's not already there
     */
    prePatchOptionsArray() {
        try {
            // Recursively walk the React Fiber tree
            const walkFiber = (fiber, depth = 0) => {
                // Prevent infinite loops
                if (!fiber || depth > 50) return false;
                
                // Check if this fiber node has an options array (likely a Select component)
                if (fiber.memoizedProps?.options && Array.isArray(fiber.memoizedProps.options)) {
                    const options = fiber.memoizedProps.options;
                    
                    // Verify this is the timeout dropdown by checking for known timeout values
                    const hasTimeoutValues = options.some(opt => 
                        opt?.value === 60 || opt?.value === 300 || opt?.value === 600
                    );
                    
                    // If it's the right dropdown and doesn't have our option, add it
                    if (hasTimeoutValues && !options.some(opt => opt?.value === 0)) {
                        console.log("[AlwaysNotify] Pre-patching options array");
                        options.unshift({
                            value: 0,
                            label: "Immediate"
                        });
                        return true;
                    }
                }
                
                // Continue walking the tree
                if (fiber.child) {
                    if (walkFiber(fiber.child, depth + 1)) return true;
                }
                
                if (fiber.sibling) {
                    if (walkFiber(fiber.sibling, depth + 1)) return true;
                }
                
                return false;
            };
            
            // Start from the root React element
            const rootElement = document.querySelector('#app-mount');
            if (rootElement) {
                const fiberKey = Object.keys(rootElement).find(key => key.startsWith('__reactFiber'));
                if (fiberKey) {
                    walkFiber(rootElement[fiberKey]);
                }
            }
        } catch (e) {
            console.error("[AlwaysNotify] Error in pre-patch:", e);
        }
    }

    /**
     * Sets up a MutationObserver to watch for dropdown menus appearing in the DOM
     * When the timeout dropdown is opened, we inject our "Immediate" option
     */
    setupUIPatching() {
        this.observer = new MutationObserver((mutations) => {
            // Check each mutation for new nodes
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    // Only process element nodes (not text nodes, etc.)
                    if (node.nodeType === 1) {
                        this.processDropdownNode(node);
                    }
                }
            }
        });

        // Start observing the entire document body for changes
        this.observer.observe(document.body, {
            childList: true,  // Watch for added/removed children
            subtree: true     // Watch all descendants, not just direct children
        });
        
        console.log("[AlwaysNotify] UI patching active");
    }

    /**
     * Processes a newly added DOM node to check if it's a timeout dropdown
     * If it is, injects the "Immediate" option
     * 
     * @param {Node} node - The DOM node to process
     */
    processDropdownNode(node) {
        if (!node.querySelectorAll) return;
        
        // Find all option elements in the node
        const optionElements = node.querySelectorAll('[role="option"], [class*="option"]');
        
        if (optionElements.length === 0) return;

        // Check if any options contain "minute" text (indicates timeout dropdown)
        let hasTimeoutOptions = false;
        optionElements.forEach(el => {
            const text = el.textContent || '';
            if (text.includes('minute') || text.includes('Minute')) {
                hasTimeoutOptions = true;
            }
        });

        if (!hasTimeoutOptions) return;

        console.log("[AlwaysNotify] Found timeout dropdown, injecting 'Immediate' option");
        
        // Try to inject from both first and last option for better success rate
        this.injectViaReact(optionElements[0]);
        
        if (optionElements.length > 1) {
            this.injectViaReact(optionElements[optionElements.length - 1]);
        }
    }

    /**
     * Injects the "Immediate" option by finding and modifying the React props
     * This walks up the React Fiber tree from a dropdown option element to find
     * the parent Select component's options array
     * 
     * @param {Element} firstOption - A DOM element from the dropdown to start from
     */
    injectViaReact(firstOption) {
        try {
            // Get the React Fiber key from the DOM element
            const fiberKey = Object.keys(firstOption).find(key => key.startsWith('__reactFiber'));
            if (!fiberKey) return;

            let fiber = firstOption[fiberKey];
            let attempts = 0;
            
            // Walk up the fiber tree to find the Select component
            while (fiber && attempts < 50) {
                if (fiber.memoizedProps?.options && Array.isArray(fiber.memoizedProps.options)) {
                    const options = fiber.memoizedProps.options;
                    
                    // Verify this is the timeout dropdown
                    const hasTimeoutValues = options.some(opt => 
                        opt?.value === 60 || opt?.value === 300 || opt?.value === 600
                    );
                    
                    // Inject our option if it's not already there
                    if (hasTimeoutValues && !options.some(opt => opt?.value === 0)) {
                        console.log("[AlwaysNotify] Injecting into options array");
                        options.unshift({
                            value: 0,
                            label: "Immediate"
                        });
                        
                        // Also patch pendingProps if it exists and is a different reference
                        if (fiber.pendingProps?.options && fiber.pendingProps.options !== options) {
                            if (!fiber.pendingProps.options.some(opt => opt?.value === 0)) {
                                fiber.pendingProps.options.unshift({
                                    value: 0,
                                    label: "Immediate"
                                });
                            }
                        }
                        
                        console.log("[AlwaysNotify] Successfully injected 'Immediate'");
                        return;
                    }
                }
                
                // Move up to the parent fiber
                fiber = fiber.return;
                attempts++;
            }
        } catch (e) {
            console.error("[AlwaysNotify] Error injecting via React:", e);
        }
    }

    /**
     * Called when the plugin is enabled
     * Sets up all the necessary patches and sends the initial API request
     */
    start() {
        // Verify we have the required Discord modules
        if (!this.Dispatcher || !this.TokenModule) {
            console.error("[AlwaysNotify] CRITICAL: Could not find required modules.");
            BdApi.UI.showToast("AlwaysNotify Error: Plugin is out of date.", { type: "error" });
            return;
        }

        // 1. Set up DOM observer to watch for dropdown menus
        this.setupUIPatching();

        // 2. Pre-patch the options array multiple times to ensure it's caught
        //    This runs at different intervals to catch the dropdown whenever it loads
        setTimeout(() => this.prePatchOptionsArray(), 500);
        setTimeout(() => this.prePatchOptionsArray(), 1000);
        setTimeout(() => this.prePatchOptionsArray(), 2000);
        
        // Continue pre-patching periodically in case user navigates away and back
        this.prePatchInterval = setInterval(() => this.prePatchOptionsArray(), 5000);

        // 3. Send the API request to set notification timeout to 0 (Immediate)
        //    Short delay allows Discord to finish initializing
        setTimeout(() => {
            this.setAfkTimeout(
                0,
                this.PROTO_STRING_IMMEDIATE,
                "Notifications set to IMMEDIATE.",
                "success"
            );
        }, 1000);

        // 4. Start listening for Discord settings changes
        //    This lets us log user selections and prevent conflicts
        this.patchCancel = BdApi.Patcher.before("AlwaysNotify", this.Dispatcher, "dispatch", (thisObject, [action]) => {
            this.onDispatch(action);
        });

        console.log("[AlwaysNotify] Plugin started successfully");
    }

    /**
     * Called when the plugin is disabled
     * Cleans up all patches, observers, and intervals
     */
    stop() {
        // Remove dispatcher listener
        if (this.patchCancel) {
            this.patchCancel();
            this.patchCancel = null;
        }

        // Stop DOM observer
        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        // Stop pre-patch interval
        if (this.prePatchInterval) {
            clearInterval(this.prePatchInterval);
            this.prePatchInterval = null;
        }

        // Remove all BetterDiscord patches
        BdApi.Patcher.unpatchAll("AlwaysNotify");

        console.log("[AlwaysNotify] Plugin stopped");
        BdApi.UI.showToast("AlwaysNotify: Plugin disabled.", { type: "info" });
    }
};
