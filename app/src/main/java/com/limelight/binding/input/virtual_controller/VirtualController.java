package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.view.View;
import android.widget.FrameLayout;
import com.limelight.binding.input.ControllerHandler;
import com.limelight.binding.input.KeyboardTranslator;

import android.preference.PreferenceManager;

public class VirtualController {
    public static final short BUTTON_UP = 0x0001;
    public static final short BUTTON_DOWN = 0x0002;
    public static final short BUTTON_LEFT = 0x0004;
    public static final short BUTTON_RIGHT = 0x0008;
    public static final short BUTTON_START = 0x0010;
    public static final short BUTTON_BACK = 0x0020;
    public static final short BUTTON_LSB = 0x0040;
    public static final short BUTTON_RSB = 0x0080;
    public static final short BUTTON_LB = 0x0100;
    public static final short BUTTON_RB = 0x0200;
    public static final short BUTTON_GUIDE = 0x0400;
    public static final short BUTTON_A = 0x1000;
    public static final short BUTTON_B = 0x2000;
    public static final short BUTTON_X = 0x4000;
    public static final short BUTTON_Y = (short) 0x8000;

    public enum ControllerMode {
        Active,
        MoveButtons,
        ResizeButtons
    }

    public enum LayoutMode {
        Gamepad,
        Keyboard,
        Always
    }

    public static class ControllerInputContext {
        public int buttonFlags = 0;
        public byte leftTrigger = 0;
        public byte rightTrigger = 0;
        public short leftStickX = 0;
        public short leftStickY = 0;
        public short rightStickX = 0;
        public short rightStickY = 0;
    }

    private final Context context;
    private final ControllerHandler controllerHandler;
    private final FrameLayout container;
    private final KeyboardTranslator keyboardTranslator = new KeyboardTranslator();
    private ControllerMode controllerMode = ControllerMode.Active;
    private LayoutMode layoutMode = LayoutMode.Gamepad;
    private boolean fnPressed = false;
    private VirtualControllerElement.ElementInteractionListener interactionListener;
    private final ControllerInputContext inputContext = new ControllerInputContext();
    private boolean rightTouchpadMode = false;
    private int globalOpacity = 100;

    public VirtualController(ControllerHandler controllerHandler, FrameLayout container, Context context) {
        this.controllerHandler = controllerHandler;
        this.container = container;
        this.context = context;

        // Load global opacity from preferences
        globalOpacity = PreferenceManager.getDefaultSharedPreferences(context)
                .getInt("seekbar_osc_opacity", 90);

        if (container != null) {
            // Only remove existing virtual controller elements, not the stream view or overlays
            for (int i = 0; i < container.getChildCount(); ) {
                View child = container.getChildAt(i);
                if (child instanceof VirtualControllerElement) {
                    container.removeViewAt(i);
                } else {
                    i++;
                }
            }
        }
        
        // Initialize and load the layout configuration elements
        VirtualControllerConfigurationLoader loader = new VirtualControllerConfigurationLoader(context);
        loader.loadConfiguration(this);
    }

    public void sendControllerArrivalEvent() {
        if (controllerHandler != null) {
            controllerHandler.sendControllerArrivalEvent((byte)0, (short)1, (byte)1, 0xFFFFFFFF, (short)0x01);
        }
    }

    public ControllerMode getControllerMode() {
        return controllerMode;
    }

    public void setControllerMode(ControllerMode controllerMode) {
        this.controllerMode = controllerMode;
        if (container != null) {
            for (int i = 0; i < container.getChildCount(); i++) {
                View child = container.getChildAt(i);
                if (child instanceof VirtualControllerElement element) {
                    element.actionCancel();
                }
            }
        }
    }

    public LayoutMode getLayoutMode() {
        return layoutMode;
    }

    public void setLayoutMode(LayoutMode layoutMode) {
        this.layoutMode = layoutMode;
        updateElementVisibility();
        // Save the layout mode preference
        context.getSharedPreferences(VirtualControllerConfigurationLoader.OSC_PREFERENCE, Context.MODE_PRIVATE)
                .edit()
                .putString("layout_mode", layoutMode.name())
                .apply();
    }

    public void setElementInteractionListener(VirtualControllerElement.ElementInteractionListener listener) {
        this.interactionListener = listener;
        if (container != null) {
            for (int i = 0; i < container.getChildCount(); i++) {
                View child = container.getChildAt(i);
                if (child instanceof VirtualControllerElement element) {
                    element.setInteractionListener(listener);
                }
            }
        }
    }

    public boolean isFnPressed() {
        return fnPressed;
    }

    public void setFnPressed(boolean pressed) {
        this.fnPressed = pressed;
        // Trigger redraw on all components to update labels
        if (container != null) {
            for (int i = 0; i < container.getChildCount(); i++) {
                container.getChildAt(i).invalidate();
            }
        }
    }

    public KeyboardTranslator getKeyboardTranslator() {
        return keyboardTranslator;
    }

    public int getGlobalOpacity() {
        return globalOpacity;
    }

    private void updateElementVisibility() {
        if (container != null) {
            for (int i = 0; i < container.getChildCount(); i++) {
                View child = container.getChildAt(i);
                if (child instanceof VirtualControllerElement element) {
                    if (element.getLayoutMode() == layoutMode || element.getLayoutMode() == LayoutMode.Always) {
                        element.setVisibility(View.VISIBLE);
                    } else {
                        element.setVisibility(View.GONE);
                    }
                }
            }
        }
    }

    public void addElement(VirtualControllerElement element) {
        if (container != null) {
            container.addView(element);
            
            element.setInteractionListener(interactionListener);

            if (element instanceof AnalogStick stick) {
                stick.addAnalogStickListener(new AnalogStick.AnalogStickListener() {
                    @Override
                    public void onMovement(float x, float y) {
                        if (element.getElementId() == VirtualControllerElement.EID_LS) {
                            inputContext.leftStickX = (short) (x * 32767);
                            inputContext.leftStickY = (short) (-(y * 32767));
                        } else if (element.getElementId() == VirtualControllerElement.EID_RS) {
                            inputContext.rightStickX = (short) (x * 32767);
                            inputContext.rightStickY = (short) (-(y * 32767));
                        }
                        sendControllerInputContext();
                    }

                    @Override
                    public void onClick() {
                        if (element.getElementId() == VirtualControllerElement.EID_LS) {
                            updateButton(BUTTON_LSB, true);
                        } else if (element.getElementId() == VirtualControllerElement.EID_RS) {
                            updateButton(BUTTON_RSB, true);
                        }
                    }

                    @Override
                    public void onDoubleClick() {}

                    @Override
                    public void onRevoke() {
                        if (element.getElementId() == VirtualControllerElement.EID_LS) {
                            updateButton(BUTTON_LSB, false);
                        } else if (element.getElementId() == VirtualControllerElement.EID_RS) {
                            updateButton(BUTTON_RSB, false);
                        }
                    }
                });
            }

            // Set initial visibility based on current layout mode
            if (element.getLayoutMode() == layoutMode || element.getLayoutMode() == LayoutMode.Always) {
                element.setVisibility(View.VISIBLE);
            } else {
                element.setVisibility(View.GONE);
            }
        }
    }

    public ControllerInputContext getControllerInputContext() {
        return inputContext;
    }

    public void sendControllerInputContext() {
        if (controllerHandler != null) {
            controllerHandler.sendControllerInput((short)0, (short)1, inputContext.buttonFlags,
                    inputContext.leftTrigger, inputContext.rightTrigger,
                    inputContext.leftStickX, inputContext.leftStickY,
                    inputContext.rightStickX, inputContext.rightStickY);
        }
    }

    private void updateButton(short button, boolean pressed) {
        if (pressed) {
            inputContext.buttonFlags |= button;
        } else {
            inputContext.buttonFlags &= ~button;
        }
        sendControllerInputContext();
    }

    public void setAPressed(boolean pressed) { updateButton(BUTTON_A, pressed); }
    public void setBPressed(boolean pressed) { updateButton(BUTTON_B, pressed); }
    public void setXPressed(boolean pressed) { updateButton(BUTTON_X, pressed); }
    public void setYPressed(boolean pressed) { updateButton(BUTTON_Y, pressed); }
    public void setLBPressed(boolean pressed) { updateButton(BUTTON_LB, pressed); }
    public void setRBPressed(boolean pressed) { updateButton(BUTTON_RB, pressed); }
    public void setBackPressed(boolean pressed) { updateButton(BUTTON_BACK, pressed); }
    public void setStartPressed(boolean pressed) { updateButton(BUTTON_START, pressed); }
    public void setL3Pressed(boolean pressed) { updateButton(BUTTON_LSB, pressed); }
    public void setR3Pressed(boolean pressed) { updateButton(BUTTON_RSB, pressed); }
    public void setGuidePressed(boolean pressed) { updateButton(BUTTON_GUIDE, pressed); }

    public void setUpPressed(boolean pressed) { updateButton(BUTTON_UP, pressed); }
    public void setDownPressed(boolean pressed) { updateButton(BUTTON_DOWN, pressed); }
    public void setLeftPressed(boolean pressed) { updateButton(BUTTON_LEFT, pressed); }
    public void setRightPressed(boolean pressed) { updateButton(BUTTON_RIGHT, pressed); }

    public void setLTPressed(boolean pressed) {
        inputContext.leftTrigger = (byte) (pressed ? 255 : 0);
        sendControllerInputContext();
    }

    public void setRTPressed(boolean pressed) {
        inputContext.rightTrigger = (byte) (pressed ? 255 : 0);
        sendControllerInputContext();
    }

    public FrameLayout getContainer() {
        return container;
    }

    public boolean isRightTouchpadMode() {
        return rightTouchpadMode;
    }

    public void setRightTouchpadMode(boolean rightTouchpadMode) {
        this.rightTouchpadMode = rightTouchpadMode;
        if (container != null) {
            container.invalidate();
            for (int i = 0; i < container.getChildCount(); i++) {
                container.getChildAt(i).invalidate();
            }
        }
    }

    public void handleRightTouchpadDelta(float dx, float dy) {
        if (controllerHandler != null) {
            controllerHandler.sendMouseMove((short)dx, (short)dy);
        }
    }

    public void refreshLayout() {}
    public void show() {
        if (container != null) {
            container.setVisibility(View.VISIBLE);
        }
    }
    public void hide() {
        if (container != null) {
            container.setVisibility(View.GONE);
        }
    }

    public void sendKeyScancode(short scancode, boolean isDown) {
        sendKeyboardInput(scancode, isDown);
    }

    public void tapKeyScancode(short scancode) {
        sendKeyScancode(scancode, true);
        sendKeyScancode(scancode, false);
    }

    public void sendKeyboardInput(short scancode, boolean isDown) {
        if (controllerHandler != null) {
            controllerHandler.sendKeyboardInput(scancode, isDown);
        }
    }

    public void sendMouseMove(short deltaX, short deltaY) {
        if (controllerHandler != null) {
            controllerHandler.sendMouseMove(deltaX, deltaY);
        }
    }
}
