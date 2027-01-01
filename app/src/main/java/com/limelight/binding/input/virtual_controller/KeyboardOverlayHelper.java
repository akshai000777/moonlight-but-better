package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.GridLayout;

public class KeyboardOverlayHelper {

    // USB HID Keyboard Scancodes
    public static final short SCANCODE_ESCAPE       = 0x29;
    public static final short SCANCODE_TAB          = 0x2B;
    public static final short SCANCODE_CAPS_LOCK    = 0x39;
    public static final short SCANCODE_LSHIFT       = 0xE1;
    public static final short SCANCODE_LCTRL        = 0xE0;
    public static final short SCANCODE_LMETA        = 0xE3; // Windows / Super Key
    public static final short SCANCODE_LALT         = 0xE2;
    public static final short SCANCODE_BACKSPACE    = 0x2A;
    public static final short SCANCODE_ENTER        = 0x28;
    public static final short SCANCODE_INSERT       = 0x49;
    public static final short SCANCODE_DELETE       = 0x4C;
    public static final short SCANCODE_HOME         = 0x4A;
    public static final short SCANCODE_END          = 0x4D;
    public static final short SCANCODE_PAGE_UP      = 0x4B;
    public static final short SCANCODE_PAGE_DOWN    = 0x4E;
    public static final short SCANCODE_PRINTSCREEN  = 0x46;
    public static final short SCANCODE_SCROLL_LOCK  = 0x47;
    public static final short SCANCODE_UP_ARROW     = 0x52;
    public static final short SCANCODE_DOWN_ARROW   = 0x51;
    public static final short SCANCODE_LEFT_ARROW   = 0x50;
    public static final short SCANCODE_RIGHT_ARROW  = 0x4F;

    // Number Row Scancodes (0x1E = 1, 0x27 = 0)
    public static final short SCANCODE_1            = 0x1E;
    public static final short SCANCODE_MINUS        = 0x2D;
    public static final short SCANCODE_EQUAL        = 0x2E;

    // Function Key Base Scancode (0x3A = F1)
    public static final short SCANCODE_F1           = 0x3A;

    private final VirtualController controller;
    private final Context context;
    private final FrameLayout rootLayout;

    private Button buttonToggleKeyboard;
    private FrameLayout keyboardOverlayLayout;
    private boolean isOverlayVisible = false;
    private boolean isFnHeld = false;

    // Sticky Modifier States
    private boolean isCtrlActive = false;
    private boolean isAltActive = false;
    private boolean isShiftActive = false;
    private boolean isMetaActive = false;

    public KeyboardOverlayHelper(VirtualController controller, FrameLayout rootLayout, Context context) {
        this.controller = controller;
        this.rootLayout = rootLayout;
        this.context = context;

        setupToggleButton();
    }

    private void setupToggleButton() {
        buttonToggleKeyboard = new Button(context);
        buttonToggleKeyboard.setAlpha(0.35f);
        buttonToggleKeyboard.setFocusable(false);
        buttonToggleKeyboard.setText("KB");
        buttonToggleKeyboard.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                toggleKeyboardOverlay();
            }
        });
    }

    public void attachToggleButton(int buttonSize, int screenWidth) {
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(buttonSize, buttonSize);
        params.leftMargin = screenWidth - (buttonSize * 2) - 30;
        params.topMargin = 15;
        rootLayout.addView(buttonToggleKeyboard, params);
    }

    public void removeToggleButton() {
        rootLayout.removeView(buttonToggleKeyboard);
        hideKeyboardOverlay();
    }

    public void setVisibility(int visibility) {
        if (buttonToggleKeyboard != null) {
            buttonToggleKeyboard.setVisibility(visibility);
        }
        if (visibility == View.INVISIBLE) {
            hideKeyboardOverlay();
        }
    }

    public void toggleKeyboardOverlay() {
        isOverlayVisible = !isOverlayVisible;
        if (isOverlayVisible) {
            showKeyboardOverlay();
        } else {
            hideKeyboardOverlay();
        }
    }

    public void hideKeyboardOverlay() {
        if (keyboardOverlayLayout != null) {
            rootLayout.removeView(keyboardOverlayLayout);
            keyboardOverlayLayout = null;
        }
        isOverlayVisible = false;
    }

    private void showKeyboardOverlay() {
        if (keyboardOverlayLayout != null) {
            rootLayout.removeView(keyboardOverlayLayout);
        }

        keyboardOverlayLayout = new FrameLayout(context);
        keyboardOverlayLayout.setBackgroundColor(Color.argb(210, 0, 0, 0));
        keyboardOverlayLayout.setClickable(true); // Prevent clicks passing through to game

        GridLayout grid = new GridLayout(context);
        grid.setColumnCount(6);

        // Map format: { Primary Label, FN Mode Label, Base Scancode, FN Scancode }
        Object[][] keyDefinitions = {
            {"ESC",    "ESC",    SCANCODE_ESCAPE,       SCANCODE_ESCAPE},
            {"TAB",    "TAB",    SCANCODE_TAB,          SCANCODE_TAB},
            {"CAPS",   "CAPS",   SCANCODE_CAPS_LOCK,    SCANCODE_CAPS_LOCK},
            {"SHIFT",  "SHIFT",  SCANCODE_LSHIFT,       SCANCODE_LSHIFT},
            {"CTRL",   "CTRL",   SCANCODE_LCTRL,        SCANCODE_LCTRL},
            {"WIN",    "WIN",    SCANCODE_LMETA,        SCANCODE_LMETA},
            {"ALT",    "ALT",    SCANCODE_LALT,         SCANCODE_LALT},
            {"FN",     "FN",     (short) 0,             (short) 0},
            {"INS",    "INS",    SCANCODE_INSERT,       SCANCODE_INSERT},
            {"DEL",    "DEL",    SCANCODE_DELETE,       SCANCODE_DELETE},
            {"HOME",   "HOME",   SCANCODE_HOME,         SCANCODE_HOME},
            {"END",    "END",    SCANCODE_END,          SCANCODE_END},
            {"PGUP",   "PGUP",   SCANCODE_PAGE_UP,      SCANCODE_PAGE_UP},
            {"PGDN",   "PGDN",   SCANCODE_PAGE_DOWN,    SCANCODE_PAGE_DOWN},
            {"PRTSCR", "PRTSCR", SCANCODE_PRINTSCREEN,  SCANCODE_PRINTSCREEN},
            {"SCRLCK", "SCRLCK", SCANCODE_SCROLL_LOCK,  SCANCODE_SCROLL_LOCK},
            {"BKSP",   "BKSP",   SCANCODE_BACKSPACE,    SCANCODE_BACKSPACE},
            {"ENTER",  "ENTER",  SCANCODE_ENTER,        SCANCODE_ENTER},
            {"←",      "←",      SCANCODE_LEFT_ARROW,   SCANCODE_LEFT_ARROW},
            {"↑",      "↑",      SCANCODE_UP_ARROW,     SCANCODE_UP_ARROW},
            {"↓",      "↓",      SCANCODE_DOWN_ARROW,   SCANCODE_DOWN_ARROW},
            {"→",      "→",      SCANCODE_RIGHT_ARROW,  SCANCODE_RIGHT_ARROW},
            {"1",      "F1",     SCANCODE_1,            (short) (SCANCODE_F1 + 0)},
            {"2",      "F2",     (short)(SCANCODE_1+1), (short) (SCANCODE_F1 + 1)},
            {"3",      "F3",     (short)(SCANCODE_1+2), (short) (SCANCODE_F1 + 2)},
            {"4",      "F4",     (short)(SCANCODE_1+3), (short) (SCANCODE_F1 + 3)},
            {"5",      "F5",     (short)(SCANCODE_1+4), (short) (SCANCODE_F1 + 4)},
            {"6",      "F6",     (short)(SCANCODE_1+5), (short) (SCANCODE_F1 + 5)},
            {"7",      "F7",     (short)(SCANCODE_1+6), (short) (SCANCODE_F1 + 6)},
            {"8",      "F8",     (short)(SCANCODE_1+7), (short) (SCANCODE_F1 + 7)},
            {"9",      "F9",     (short)(SCANCODE_1+8), (short) (SCANCODE_F1 + 8)},
            {"0",      "F10",    (short)(SCANCODE_1+9), (short) (SCANCODE_F1 + 9)},
            {"-",      "F11",    SCANCODE_MINUS,        (short) (SCANCODE_F1 + 10)},
            {"=",      "F12",    SCANCODE_EQUAL,        (short) (SCANCODE_F1 + 11)}
        };

        for (final Object[] keyData : keyDefinitions) {
            final String label = (String) keyData[0];
            final String fnLabel = (String) keyData[1];
            final short scancodeBase = (short) keyData[2];
            final short scancodeFn = (short) keyData[3];

            final Button btn = new Button(context);
            btn.setText(isFnHeld ? fnLabel : label);
            btn.setTextSize(10f);

            updateButtonHighlight(btn, label);

            btn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    short activeScancode = isFnHeld ? scancodeFn : scancodeBase;
                    handleKeyPress(label, activeScancode, btn);
                }
            });

            grid.addView(btn);
        }

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        );
        params.gravity = Gravity.CENTER;

        keyboardOverlayLayout.addView(grid, params);
        rootLayout.addView(keyboardOverlayLayout);
    }

    private void handleKeyPress(String label, short scancode, Button btn) {
        if ("FN".equals(label)) {
            isFnHeld = !isFnHeld;
            showKeyboardOverlay();
            return;
        }

        if ("CTRL".equals(label)) {
            isCtrlActive = !isCtrlActive;
            controller.sendKeyScancode(SCANCODE_LCTRL, isCtrlActive);
            showKeyboardOverlay();
            return;
        }
        if ("ALT".equals(label)) {
            isAltActive = !isAltActive;
            controller.sendKeyScancode(SCANCODE_LALT, isAltActive);
            showKeyboardOverlay();
            return;
        }
        if ("SHIFT".equals(label)) {
            isShiftActive = !isShiftActive;
            controller.sendKeyScancode(SCANCODE_LSHIFT, isShiftActive);
            showKeyboardOverlay();
            return;
        }
        if ("WIN".equals(label)) {
            isMetaActive = !isMetaActive;
            controller.sendKeyScancode(SCANCODE_LMETA, isMetaActive);
            showKeyboardOverlay();
            return;
        }

        if (scancode != 0) {
            controller.tapKeyScancode(scancode);
        }
    }

    private void updateButtonHighlight(Button btn, String label) {
        if (("CTRL".equals(label) && isCtrlActive) ||
            ("ALT".equals(label) && isAltActive) ||
            ("SHIFT".equals(label) && isShiftActive) ||
            ("WIN".equals(label) && isMetaActive) ||
            ("FN".equals(label) && isFnHeld)) {
            btn.setBackgroundColor(Color.RED);
        }
    }
}