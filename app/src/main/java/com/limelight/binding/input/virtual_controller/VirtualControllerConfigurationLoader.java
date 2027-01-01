package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.util.DisplayMetrics;
import android.view.View;
import android.widget.FrameLayout;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

public class VirtualControllerConfigurationLoader {

    public static final String OSC_PREFERENCE = "osc_config_pref";

    private final Context context;
    private final File configFile;

    public VirtualControllerConfigurationLoader(Context context) {
        this.context = context;
        this.configFile = new File(context.getFilesDir(), "virtual_controller_config.json");
    }

    private void setElementBounds(VirtualControllerElement element, int left, int top, int width, int height) {
        DisplayMetrics metrics = context.getResources().getDisplayMetrics();
        float density = metrics.density;
        
        int screenW = (int) (Math.max(metrics.widthPixels, metrics.heightPixels) / density);
        int screenH = (int) (Math.min(metrics.widthPixels, metrics.heightPixels) / density);

        width = Math.min(width, screenW);
        height = Math.min(height, screenH);
        left = Math.max(0, Math.min(left, screenW - width));
        top = Math.max(0, Math.min(top, screenH - height));
        
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams((int)(width * density), (int)(height * density));
        lp.leftMargin = (int)(left * density);
        lp.topMargin = (int)(top * density);
        element.setLayoutParams(lp);
    }

    public void loadConfiguration(VirtualController virtualController) {
        String modeName = context.getSharedPreferences(OSC_PREFERENCE, Context.MODE_PRIVATE)
                .getString("layout_mode", VirtualController.LayoutMode.Gamepad.name());
        try {
            virtualController.setLayoutMode(VirtualController.LayoutMode.valueOf(modeName));
        } catch (Exception ignored) {}

        FrameLayout container = virtualController.getContainer();
        int originalVisibility = container != null ? container.getVisibility() : View.VISIBLE;
        if (container != null) container.setVisibility(View.GONE);

        try {
            loadGamepadConfiguration(virtualController);
            loadKeyboardConfiguration(virtualController);

            if (configFile.exists() && container != null) {
                try (FileInputStream fis = new FileInputStream(configFile)) {
                    byte[] data = new byte[(int) configFile.length()];
                    int read = fis.read(data);
                    if (read > 0) {
                        String json = new String(data, 0, read, StandardCharsets.UTF_8);
                        JSONObject config = new JSONObject(json);
                        JSONArray elements = config.getJSONArray("ELEMENTS");
                        
                        for (int i = 0; i < elements.length(); i++) {
                            JSONObject elementConfig = elements.getJSONObject(i);
                            int id = elementConfig.getInt("ID");
                            
                            for (int j = 0; j < container.getChildCount(); j++) {
                                View child = container.getChildAt(j);
                                if (child instanceof VirtualControllerElement element) {
                                    if (element.getElementId() == id) {
                                        element.loadConfiguration(elementConfig);
                                        break;
                                    }
                                }
                            }
                        }
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            }
        } finally {
            if (container != null) container.setVisibility(originalVisibility);
        }
    }

    private void loadGamepadConfiguration(VirtualController virtualController) {
        DisplayMetrics metrics = context.getResources().getDisplayMetrics();
        float density = metrics.density;
        int screenW = (int) (Math.max(metrics.widthPixels, metrics.heightPixels) / density);
        int screenH = (int) (Math.min(metrics.widthPixels, metrics.heightPixels) / density);

        int stickSize = 140;
        int dpadSize = 120;
        int btnSize = 60;
        int triggerW = 90;
        int triggerH = 60;
        int topMargin = 10;
        int sideMargin = 20;

        // DPAD
        addGamepadElement(virtualController, new DigitalPad(virtualController, context, VirtualControllerElement.EID_DPAD), 
            sideMargin + 10, screenH - dpadSize - 20, dpadSize, dpadSize);

        // Left Stick
        addGamepadElement(virtualController, new LeftAnalogStick(virtualController, context, VirtualControllerElement.EID_LS), 
            sideMargin, screenH - stickSize - dpadSize - 40, stickSize, stickSize);

        // LT/LB
        addGamepadElement(virtualController, new LeftTrigger(virtualController, context, VirtualControllerElement.EID_LT), 
            sideMargin, topMargin, triggerW, triggerH);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_LB), 
            sideMargin + triggerW + 10, topMargin, triggerW, triggerH);

        // Right Side
        int rightX = screenW - sideMargin - stickSize;
        addGamepadElement(virtualController, new RightAnalogStick(virtualController, context, VirtualControllerElement.EID_RS), 
            rightX, screenH - stickSize - 20, stickSize, stickSize);

        // ABXY
        int clusterX = rightX - 20;
        int clusterY = screenH - stickSize - 180;
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_A), clusterX + 60, clusterY + 120, btnSize, btnSize);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_B), clusterX + 120, clusterY + 60, btnSize, btnSize);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_X), clusterX, clusterY + 60, btnSize, btnSize);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_Y), clusterX + 60, clusterY, btnSize, btnSize);

        // RT/RB
        addGamepadElement(virtualController, new RightTrigger(virtualController, context, VirtualControllerElement.EID_RT), 
            screenW - sideMargin - triggerW, topMargin, triggerW, triggerH);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_RB), 
            screenW - sideMargin - triggerW * 2 - 10, topMargin, triggerW, triggerH);

        // Center Area
        int centerX = screenW / 2;
        addGamepadElement(virtualController, new GearSettingsButton(virtualController, context, VirtualControllerElement.EID_GEAR_SETTINGS), centerX - 40, topMargin, 80, 80);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_GDB), centerX - 30, 100, 60, 60);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_BACK), centerX - 100, 110, 50, 50);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_START), centerX + 50, 110, 50, 50);

        // L3/R3/Touchpad Toggle
        addGamepadElement(virtualController, new TouchpadToggleButton(virtualController, context, VirtualControllerElement.EID_TOUCHPAD_TOGGLE), screenW - 140, 100, 120, 50);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_LSB), sideMargin + stickSize + 5, screenH - stickSize - dpadSize - 30, 50, 50);
        addGamepadElement(virtualController, new DigitalButton(virtualController, context, VirtualControllerElement.EID_RSB), rightX - 55, screenH - stickSize - 20, 50, 50);
    }

    private void addGamepadElement(VirtualController virtualController, VirtualControllerElement element, int x, int y, int w, int h) {
        setElementBounds(element, x, y, w, h);
        virtualController.addElement(element);
    }

    private void loadKeyboardConfiguration(VirtualController virtualController) {
        DisplayMetrics metrics = context.getResources().getDisplayMetrics();
        float density = metrics.density;
        int screenW = (int) (Math.max(metrics.widthPixels, metrics.heightPixels) / density);
        int screenH = (int) (Math.min(metrics.widthPixels, metrics.heightPixels) / density);
        
        int startX = 10;
        int btnH = 35;
        int spacing = 3;
        int btnW = (screenW - (startX * 2) - (spacing * 15)) / 16;
        int startY = screenH - (btnH * 4) - (spacing * 5) - 10;

        if (btnW < 20) btnW = 20;
        if (btnW > 60) btnW = 60;

        // Row 1
        addKey(virtualController, VirtualControllerElement.EID_KEY_ESC, startX, startY, btnW, btnH);
        for (int i = 1; i <= 9; i++) addKey(virtualController, VirtualControllerElement.EID_KEY_1 + (i - 1), startX + (btnW + spacing) * i, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_0, startX + (btnW + spacing) * 10, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_F11, startX + (btnW + spacing) * 11, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_F12, startX + (btnW + spacing) * 12, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_PRTSCR, startX + (btnW + spacing) * 13, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_SCRLCK, startX + (btnW + spacing) * 14, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_PAUSE, startX + (btnW + spacing) * 15, startY, btnW, btnH);

        // Row 2
        startY += btnH + spacing;
        addKey(virtualController, VirtualControllerElement.EID_KEY_TAB, startX, startY, (int)(btnW * 1.2), btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_CAPS, startX + (int)(btnW * 1.2) + spacing, startY, (int)(btnW * 1.5), btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_BACKSPACE, startX + (int)(btnW * 2.7) + spacing * 2, startY, (int)(btnW * 1.2), btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_INS, startX + (int)(btnW * 3.9) + spacing * 3, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_DEL, startX + (int)(btnW * 4.9) + spacing * 4, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_HOME, startX + (int)(btnW * 5.9) + spacing * 5, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_END, startX + (int)(btnW * 6.9) + spacing * 6, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_PGUP, startX + (int)(btnW * 7.3) + spacing * 7, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_PGDN, startX + (int)(btnW * 8.9) + spacing * 8, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_ENTER, startX + (int)(btnW * 9.9) + spacing * 9, startY, (int)(btnW * 2.5), btnH);

        // Row 3
        startY += btnH + spacing;
        addKey(virtualController, VirtualControllerElement.EID_KEY_LCTRL, startX, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_LSHIFT, startX + btnW + spacing, startY, (int)(btnW * 1.5), btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_LMETA, startX + (int)(btnW * 2.5) + spacing * 2, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_LALT, startX + (int)(btnW * 3.5) + spacing * 3, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_SPACE, startX + (int)(btnW * 4.5) + spacing * 4, startY, btnW * 6, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_RALT, startX + (int)(btnW * 10.5) + spacing * 5, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_RMETA, startX + (int)(btnW * 11.5) + spacing * 6, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_RCTRL, startX + (int)(btnW * 12.5) + spacing * 7, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_RSHIFT, startX + (int)(btnW * 13.5) + spacing * 8, startY, (int)(btnW * 1.5), btnH);

        // Row 4
        startY += btnH + spacing;
        addKey(virtualController, VirtualControllerElement.EID_KEY_FN, startX, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_LEFT, startX + (btnW + spacing) * 11, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_DOWN, startX + (btnW + spacing) * 12, startY, btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_UP, startX + (btnW + spacing) * 12, startY - (btnH + spacing), btnW, btnH);
        addKey(virtualController, VirtualControllerElement.EID_KEY_RIGHT, startX + (btnW + spacing) * 13, startY, btnW, btnH);
    }

    private void addKey(VirtualController virtualController, int id, int x, int y, int w, int h) {
        KeyboardButton key = new KeyboardButton(virtualController, context, id);
        setElementBounds(key, x, y, w, h);
        virtualController.addElement(key);
    }

    public void saveConfiguration(VirtualController virtualController) {
        try {
            JSONObject config = new JSONObject();
            JSONArray elements = new JSONArray();

            FrameLayout container = virtualController.getContainer();
            if (container != null) {
                for (int i = 0; i < container.getChildCount(); i++) {
                    View child = container.getChildAt(i);
                    if (child instanceof VirtualControllerElement element) {
                        JSONObject elementConfig = element.getConfiguration();
                        elementConfig.put("ID", element.getElementId());
                        elements.put(elementConfig);
                    }
                }
            }
            config.put("ELEMENTS", elements);

            try (FileOutputStream fos = new FileOutputStream(configFile)) {
                fos.write(config.toString().getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public VirtualControllerElement createElementById(VirtualController virtualController, int id) {
        return switch (id) {
            case VirtualControllerElement.EID_LS -> new LeftAnalogStick(virtualController, context, id);
            case VirtualControllerElement.EID_RS -> new RightAnalogStick(virtualController, context, id);
            case VirtualControllerElement.EID_DPAD -> new DigitalPad(virtualController, context, id);
            case VirtualControllerElement.EID_LT -> new LeftTrigger(virtualController, context, id);
            case VirtualControllerElement.EID_RT -> new RightTrigger(virtualController, context, id);
            case VirtualControllerElement.EID_TOUCHPAD_TOGGLE -> new TouchpadToggleButton(virtualController, context, id);
            case VirtualControllerElement.EID_GEAR_SETTINGS -> new GearSettingsButton(virtualController, context, id);
            default -> (id >= 100) ? new KeyboardButton(virtualController, context, id) : new DigitalButton(virtualController, context, id);
        };
    }
}
