package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.content.SharedPreferences;
import android.preference.PreferenceManager;

/**
 * Reads the AetherStream overlay preferences. All values have safe defaults so the overlay
 * keeps working even when the preference XML has not been touched yet.
 */
public final class AetherSettings {
    public static final String PREF_OVERLAY_ENABLED   = "aether_overlay_enabled";
    public static final String PREF_HAPTICS           = "aether_haptics";
    public static final String PREF_KEYBOARD_ENABLED  = "aether_keyboard_enabled";
    public static final String PREF_KEYBOARD_THEME    = "aether_keyboard_theme";
    public static final String PREF_KEYBOARD_SIZE     = "aether_keyboard_size";
    public static final String PREF_KEYBOARD_STICKY   = "aether_keyboard_sticky";
    public static final String PREF_CONTROLLER_ENABLED = "aether_controller_enabled";
    public static final String PREF_CONTROLLER_MODE   = "aether_controller_mode";
    public static final String PREF_CONTROLLER_SKIN   = "aether_controller_skin";
    public static final String PREF_CONTROLLER_SCALE  = "aether_controller_scale";

    public static final String THEME_GRAPHITE  = "graphite";
    public static final String THEME_CREAM     = "cream";
    public static final String THEME_ALUMINIUM = "aluminium";
    public static final String THEME_MIDNIGHT  = "midnight";

    public static final String SKIN_CARBON  = "carbon";
    public static final String SKIN_MIDNIGHT = "midnight";
    public static final String SKIN_WHITE   = "white";
    public static final String SKIN_GLASS   = "glass";

    public static final String MODE_FULL    = "full";
    public static final String MODE_DRIVING = "driving";

    private AetherSettings() {
    }

    private static SharedPreferences prefs(Context context) {
        return PreferenceManager.getDefaultSharedPreferences(context);
    }

    public static boolean isOverlayEnabled(Context context) {
        return prefs(context).getBoolean(PREF_OVERLAY_ENABLED, true);
    }

    public static boolean isHapticsEnabled(Context context) {
        return prefs(context).getBoolean(PREF_HAPTICS, true);
    }

    public static boolean isKeyboardEnabled(Context context) {
        return prefs(context).getBoolean(PREF_KEYBOARD_ENABLED, true);
    }

    public static boolean isStickyModifiersEnabled(Context context) {
        return prefs(context).getBoolean(PREF_KEYBOARD_STICKY, true);
    }

    public static String keyboardTheme(Context context) {
        return prefs(context).getString(PREF_KEYBOARD_THEME, THEME_GRAPHITE);
    }

    /** Deck width as a fraction of the screen width (0.60 / 0.75 / 1.0). */
    public static float keyboardDeckFraction(Context context) {
        String value = prefs(context).getString(PREF_KEYBOARD_SIZE, "75");
        try {
            int percent = Integer.parseInt(value);
            return Math.max(0.5f, Math.min(1f, percent / 100f));
        } catch (NumberFormatException e) {
            return 0.75f;
        }
    }

    public static boolean isController3DEnabled(Context context) {
        return prefs(context).getBoolean(PREF_CONTROLLER_ENABLED, true);
    }

    public static boolean isDrivingModeDefault(Context context) {
        return MODE_DRIVING.equals(prefs(context).getString(PREF_CONTROLLER_MODE, MODE_FULL));
    }

    public static String controllerSkin(Context context) {
        return prefs(context).getString(PREF_CONTROLLER_SKIN, SKIN_CARBON);
    }

    /** Controller scale in percent (75..115). */
    public static int controllerScale(Context context) {
        Object value = prefs(context).getAll().get(PREF_CONTROLLER_SCALE);
        if (value instanceof Integer) {
            return (Integer) value;
        }
        if (value instanceof String) {
            try {
                return Integer.parseInt((String) value);
            } catch (NumberFormatException e) {
                return 100;
            }
        }
        return 100;
    }
}
