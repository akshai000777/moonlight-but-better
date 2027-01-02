/**
 * Created by Karim Mreisi.
 */

package com.limelight.binding.input.virtual_controller;

import androidx.annotation.NonNull;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.util.DisplayMetrics;
import android.view.MotionEvent;
import android.view.View;
import android.widget.FrameLayout;

import org.json.JSONException;
import org.json.JSONObject;

public abstract class VirtualControllerElement extends View {
    protected static boolean _PRINT_DEBUG_INFORMATION = false;

    public static final int EID_DPAD = 1;
    public static final int EID_LT = 2;
    public static final int EID_RT = 3;
    public static final int EID_LB = 4;
    public static final int EID_RB = 5;
    public static final int EID_A = 6;
    public static final int EID_B = 7;
    public static final int EID_X = 8;
    public static final int EID_Y = 9;
    public static final int EID_BACK = 10;
    public static final int EID_START = 11;
    public static final int EID_LS = 12;
    @SuppressWarnings("unused")
    public static final int EID_RS = 13;
    public static final int EID_LSB = 14; // L3 (Left Stick Button)
    public static final int EID_RSB = 15; // R3 (Right Stick Button)
    public static final int EID_GDB = 16;
    public static final int EID_TOUCHPAD_TOGGLE = 17;
    public static final int EID_GEAR_SETTINGS = 18;
    @SuppressWarnings("unused")
    public static final int EID_KEY_ESC = 100;
    @SuppressWarnings("unused")
    public static final int EID_KEY_TAB = 101;
    @SuppressWarnings("unused")
    public static final int EID_KEY_CAPS = 102;
    @SuppressWarnings("unused")
    public static final int EID_KEY_LSHIFT = 103;
    @SuppressWarnings("unused")
    public static final int EID_KEY_LCTRL = 104;
    @SuppressWarnings("unused")
    public static final int EID_KEY_LMETA = 105;
    @SuppressWarnings("unused")
    public static final int EID_KEY_LALT = 106;
    @SuppressWarnings("unused")
    public static final int EID_KEY_SPACE = 107;
    @SuppressWarnings("unused")
    public static final int EID_KEY_RALT = 108;
    @SuppressWarnings("unused")
    public static final int EID_KEY_RMETA = 109;
    @SuppressWarnings("unused")
    public static final int EID_KEY_RCTRL = 110;
    @SuppressWarnings("unused")
    public static final int EID_KEY_RSHIFT = 111;
    @SuppressWarnings("unused")
    public static final int EID_KEY_ENTER = 112;
    @SuppressWarnings("unused")
    public static final int EID_KEY_BACKSPACE = 113;
    @SuppressWarnings("unused")
    public static final int EID_KEY_INS = 114;
    @SuppressWarnings("unused")
    public static final int EID_KEY_DEL = 115;
    @SuppressWarnings("unused")
    public static final int EID_KEY_HOME = 116;
    @SuppressWarnings("unused")
    public static final int EID_KEY_END = 117;
    @SuppressWarnings("unused")
    public static final int EID_KEY_PGUP = 118;
    @SuppressWarnings("unused")
    public static final int EID_KEY_PGDN = 119;
    @SuppressWarnings("unused")
    public static final int EID_KEY_UP = 120;
    @SuppressWarnings("unused")
    public static final int EID_KEY_DOWN = 121;
    @SuppressWarnings("unused")
    public static final int EID_KEY_LEFT = 122;
    @SuppressWarnings("unused")
    public static final int EID_KEY_RIGHT = 123;
    @SuppressWarnings("unused")
    public static final int EID_KEY_PRTSCR = 124;
    @SuppressWarnings("unused")
    public static final int EID_KEY_SCRLCK = 125;
    @SuppressWarnings("unused")
    public static final int EID_KEY_PAUSE = 126;
    @SuppressWarnings("unused")
    public static final int EID_KEY_FN = 127;
    @SuppressWarnings("unused")
    public static final int EID_KEY_1 = 128;
    @SuppressWarnings("unused")
    public static final int EID_KEY_2 = 129;
    @SuppressWarnings("unused")
    public static final int EID_KEY_3 = 130;
    @SuppressWarnings("unused")
    public static final int EID_KEY_4 = 131;
    @SuppressWarnings("unused")
    public static final int EID_KEY_5 = 132;
    @SuppressWarnings("unused")
    public static final int EID_KEY_6 = 133;
    @SuppressWarnings("unused")
    public static final int EID_KEY_7 = 134;
    @SuppressWarnings("unused")
    public static final int EID_KEY_8 = 135;
    @SuppressWarnings("unused")
    public static final int EID_KEY_9 = 136;
    @SuppressWarnings("unused")
    public static final int EID_KEY_0 = 137;
    @SuppressWarnings("unused")
    public static final int EID_KEY_F11 = 138;
    @SuppressWarnings("unused")
    public static final int EID_KEY_F12 = 139;

    private static final int CONFIG_MOVE_COLOR = 0xF0FF0000;
    private static final int CONFIG_RESIZE_COLOR = 0xF0FF00FF;
    private static final int CONFIG_SELECTED_COLOR = 0xF000FF00;

    protected VirtualController virtualController;
    protected final int elementId;
    protected VirtualController.LayoutMode layoutMode = VirtualController.LayoutMode.Gamepad;
    protected int opacity = 100;

    private final Paint paint = new Paint();

    protected int normalColor = 0x888888;
    protected int pressedColor = 0x0000FF;

    protected int startSize_x;
    protected int startSize_y;

    float position_pressed_x = 0;
    float position_pressed_y = 0;

    private enum Mode {
        Normal,
        Resize,
        Move
    }

    private Mode currentMode = Mode.Normal;

    protected VirtualControllerElement(VirtualController controller, Context context, int elementId) {
        super(context);

        this.virtualController = controller;
        this.elementId = elementId;
    }

    @SuppressWarnings("unused")
    public int getElementId() {
        return elementId;
    }

    public VirtualController.LayoutMode getLayoutMode() {
        return layoutMode;
    }

    public void setLayoutMode(VirtualController.LayoutMode layoutMode) {
        this.layoutMode = layoutMode;
    }

    protected void moveElement(int pressed_x, int pressed_y, int x, int y) {
        int newPos_x = (int) getX() + x - pressed_x;
        int newPos_y = (int) getY() + y - pressed_y;

        FrameLayout.LayoutParams layoutParams = (FrameLayout.LayoutParams) getLayoutParams();

        layoutParams.leftMargin = Math.max(newPos_x, 0);
        layoutParams.topMargin = Math.max(newPos_y, 0);
        layoutParams.rightMargin = 0;
        layoutParams.bottomMargin = 0;

        requestLayout();
    }

    protected void resizeElement(int pressed_x, int pressed_y, int width, int height) {
        FrameLayout.LayoutParams layoutParams = (FrameLayout.LayoutParams) getLayoutParams();

        int newHeight = height + (startSize_y - pressed_y);
        int newWidth = width + (startSize_x - pressed_x);

        layoutParams.height = Math.max(newHeight, 20);
        layoutParams.width = Math.max(newWidth, 20);

        requestLayout();
    }

    @Override
    protected void onDraw(@NonNull Canvas canvas) {
        onElementDraw(canvas);

        if (currentMode != Mode.Normal) {
            paint.setColor(CONFIG_SELECTED_COLOR);
            paint.setStrokeWidth(getDefaultStrokeWidth());
            paint.setStyle(Paint.Style.STROKE);

            canvas.drawRect(paint.getStrokeWidth(), paint.getStrokeWidth(),
                    getWidth() - paint.getStrokeWidth(), getHeight() - paint.getStrokeWidth(),
                    paint);
        }

        super.onDraw(canvas);
    }

    protected void actionEnableMove() {
        currentMode = Mode.Move;
    }

    protected void actionEnableResize() {
        currentMode = Mode.Resize;
    }

    protected void actionCancel() {
        currentMode = Mode.Normal;
        invalidate();
    }

    protected int getDefaultColor() {
        int color;
        if (currentMode == Mode.Move)
            color = CONFIG_MOVE_COLOR;
        else if (currentMode == Mode.Resize)
            color = CONFIG_RESIZE_COLOR;
        else
            color = normalColor;
            
        return applyOpacity(color);
    }

    protected int getPressedColor() {
        return applyOpacity(pressedColor);
    }

    protected int getDefaultStrokeWidth() {
        DisplayMetrics screen = getResources().getDisplayMetrics();
        return (int) (screen.heightPixels * 0.004f);
    }

    @SuppressWarnings("unused")
    protected void showConfigurationDialog() {
        AlertDialog.Builder alertBuilder = new AlertDialog.Builder(getContext());

        alertBuilder.setTitle("Configuration");

        CharSequence[] functions = new CharSequence[]{
                "Move",
                "Resize",
                "Cancel"
        };

        alertBuilder.setItems(functions, (dialog, which) -> {
            switch (which) {
                case 0 -> actionEnableMove();
                case 1 -> actionEnableResize();
                default -> actionCancel();
            }
        });
        AlertDialog alert = alertBuilder.create();
        alert.show();
    }

    public interface ElementInteractionListener {
        void onElementSelected(VirtualControllerElement element);
    }

    private ElementInteractionListener interactionListener;

    public void setInteractionListener(ElementInteractionListener listener) {
        this.interactionListener = listener;
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        if (virtualController.getControllerMode() == VirtualController.ControllerMode.Active) {
            if (event.getActionMasked() == MotionEvent.ACTION_DOWN
                    && AetherSettings.isHapticsEnabled(getContext())) {
                performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY,
                        android.view.HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING);
            }
            return onElementTouchEvent(event);
        }

        if (event.getActionIndex() != 0) {
            return true;
        }

        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: {
                if (interactionListener != null) {
                    interactionListener.onElementSelected(this);
                }
                position_pressed_x = event.getX();
                position_pressed_y = event.getY();
                startSize_x = getWidth();
                startSize_y = getHeight();

                if (virtualController.getControllerMode() == VirtualController.ControllerMode.MoveButtons)
                    actionEnableMove();
                else if (virtualController.getControllerMode() == VirtualController.ControllerMode.ResizeButtons)
                    actionEnableResize();

                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                switch (currentMode) {
                    case Move: {
                        moveElement(
                                (int) position_pressed_x,
                                (int) position_pressed_y,
                                (int) event.getX(),
                                (int) event.getY());
                        break;
                    }
                    case Resize: {
                        resizeElement(
                                (int) position_pressed_x,
                                (int) position_pressed_y,
                                (int) event.getX(),
                                (int) event.getY());
                        break;
                    }
                    case Normal: {
                        break;
                    }
                }
                return true;
            }
            case MotionEvent.ACTION_CANCEL:
            case MotionEvent.ACTION_UP: {
                actionCancel();
                return true;
            }
        }
        return true;
    }

    abstract protected void onElementDraw(Canvas canvas);

    abstract public boolean onElementTouchEvent(MotionEvent event);

    protected static void _DBG(String text) {
        if (_PRINT_DEBUG_INFORMATION) {
            System.out.println(text);
        }
    }

    @SuppressWarnings("unused")
    public void setColors(int normalColor, int pressedColor) {
        this.normalColor = normalColor;
        this.pressedColor = pressedColor;

        invalidate();
    }

    @SuppressWarnings("unused")
    public void setOpacity(int opacity) {
        this.opacity = opacity;
        invalidate();
    }

    public int getOpacity() {
        return opacity;
    }

    protected final int applyOpacity(int color) {
        int globalOpacity = virtualController.getGlobalOpacity();
        int finalAlpha = (int) (255 * (globalOpacity / 100.0f) * (this.opacity / 100.0f));
        return (finalAlpha << 24) | (color & 0x00FFFFFF);
    }

    protected final float getPercent(float value, float percent) {
        return value / 100 * percent;
    }

    protected final int getCorrectWidth() {
        return Math.min(getWidth(), getHeight());
    }

    public JSONObject getConfiguration() throws JSONException {
        JSONObject configuration = new JSONObject();

        FrameLayout.LayoutParams layoutParams = (FrameLayout.LayoutParams) getLayoutParams();

        configuration.put("LEFT", layoutParams.leftMargin);
        configuration.put("TOP", layoutParams.topMargin);
        configuration.put("WIDTH", layoutParams.width);
        configuration.put("HEIGHT", layoutParams.height);
        configuration.put("LAYOUT_MODE", layoutMode.name());
        configuration.put("OPACITY", opacity);

        return configuration;
    }

    @SuppressWarnings("unused")
    public void loadConfiguration(JSONObject configuration) throws JSONException {
        FrameLayout.LayoutParams layoutParams = (FrameLayout.LayoutParams) getLayoutParams();

        layoutParams.leftMargin = configuration.getInt("LEFT");
        layoutParams.topMargin = configuration.getInt("TOP");
        layoutParams.width = configuration.getInt("WIDTH");
        layoutParams.height = configuration.getInt("HEIGHT");
        
        if (configuration.has("LAYOUT_MODE")) {
            layoutMode = VirtualController.LayoutMode.valueOf(configuration.getString("LAYOUT_MODE"));
        }
        
        if (configuration.has("OPACITY")) {
            opacity = configuration.getInt("OPACITY");
        }

        requestLayout();
    }
}