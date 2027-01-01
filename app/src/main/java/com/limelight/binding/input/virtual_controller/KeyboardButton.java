package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.KeyEvent;
import android.view.MotionEvent;

import com.limelight.binding.input.KeyboardTranslator;

public class KeyboardButton extends VirtualControllerElement {

    private final Paint paint = new Paint();
    private boolean isPressed = false;
    private final RectF rect = new RectF();

    public KeyboardButton(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        this.layoutMode = VirtualController.LayoutMode.Keyboard;
        paint.setAntiAlias(true);
    }

    private String getLabel() {
        boolean fn = virtualController.isFnPressed();
        return switch (elementId) {
            case EID_KEY_ESC -> "ESC";
            case EID_KEY_TAB -> "TAB";
            case EID_KEY_CAPS -> "CAPS";
            case EID_KEY_LSHIFT, EID_KEY_RSHIFT -> "SHIFT";
            case EID_KEY_LCTRL, EID_KEY_RCTRL -> "CTRL";
            case EID_KEY_LMETA, EID_KEY_RMETA -> "META";
            case EID_KEY_LALT, EID_KEY_RALT -> "ALT";
            case EID_KEY_SPACE -> "SPACE";
            case EID_KEY_ENTER -> "ENTER";
            case EID_KEY_BACKSPACE -> "BS";
            case EID_KEY_INS -> fn ? "PRTSC" : "INS";
            case EID_KEY_DEL -> fn ? "SCRLK" : "DEL";
            case EID_KEY_HOME -> "HOME";
            case EID_KEY_END -> "END";
            case EID_KEY_PGUP -> "PGUP";
            case EID_KEY_PGDN -> "PGDN";
            case EID_KEY_UP -> "UP";
            case EID_KEY_DOWN -> "DOWN";
            case EID_KEY_LEFT -> "LEFT";
            case EID_KEY_RIGHT -> "RIGHT";
            case EID_KEY_PRTSCR -> "PRTSC";
            case EID_KEY_SCRLCK -> "SCRLK";
            case EID_KEY_PAUSE -> "PAUSE";
            case EID_KEY_FN -> "FN";
            case EID_KEY_1 -> fn ? "F1" : "1";
            case EID_KEY_2 -> fn ? "F2" : "2";
            case EID_KEY_3 -> fn ? "F3" : "3";
            case EID_KEY_4 -> fn ? "F4" : "4";
            case EID_KEY_5 -> fn ? "F5" : "5";
            case EID_KEY_6 -> fn ? "F6" : "6";
            case EID_KEY_7 -> fn ? "F7" : "7";
            case EID_KEY_8 -> fn ? "F8" : "8";
            case EID_KEY_9 -> fn ? "F9" : "9";
            case EID_KEY_0 -> fn ? "F10" : "0";
            case EID_KEY_F11 -> "F11";
            case EID_KEY_F12 -> "F12";
            default -> "";
        };
    }

    private int getAndroidKeyCode() {
        boolean fn = virtualController.isFnPressed();
        return switch (elementId) {
            case EID_KEY_ESC -> KeyEvent.KEYCODE_ESCAPE;
            case EID_KEY_TAB -> KeyEvent.KEYCODE_TAB;
            case EID_KEY_CAPS -> KeyEvent.KEYCODE_CAPS_LOCK;
            case EID_KEY_LSHIFT -> KeyEvent.KEYCODE_SHIFT_LEFT;
            case EID_KEY_RSHIFT -> KeyEvent.KEYCODE_SHIFT_RIGHT;
            case EID_KEY_LCTRL -> KeyEvent.KEYCODE_CTRL_LEFT;
            case EID_KEY_RCTRL -> KeyEvent.KEYCODE_CTRL_RIGHT;
            case EID_KEY_LMETA -> KeyEvent.KEYCODE_META_LEFT;
            case EID_KEY_RMETA -> KeyEvent.KEYCODE_META_RIGHT;
            case EID_KEY_LALT -> KeyEvent.KEYCODE_ALT_LEFT;
            case EID_KEY_RALT -> KeyEvent.KEYCODE_ALT_RIGHT;
            case EID_KEY_SPACE -> KeyEvent.KEYCODE_SPACE;
            case EID_KEY_ENTER -> KeyEvent.KEYCODE_ENTER;
            case EID_KEY_BACKSPACE -> KeyEvent.KEYCODE_DEL;
            case EID_KEY_INS -> fn ? KeyEvent.KEYCODE_SYSRQ : KeyEvent.KEYCODE_INSERT;
            case EID_KEY_DEL -> fn ? KeyEvent.KEYCODE_SCROLL_LOCK : KeyEvent.KEYCODE_FORWARD_DEL;
            case EID_KEY_HOME -> KeyEvent.KEYCODE_MOVE_HOME;
            case EID_KEY_END -> KeyEvent.KEYCODE_MOVE_END;
            case EID_KEY_PGUP -> KeyEvent.KEYCODE_PAGE_UP;
            case EID_KEY_PGDN -> KeyEvent.KEYCODE_PAGE_DOWN;
            case EID_KEY_UP -> KeyEvent.KEYCODE_DPAD_UP;
            case EID_KEY_DOWN -> KeyEvent.KEYCODE_DPAD_DOWN;
            case EID_KEY_LEFT -> KeyEvent.KEYCODE_DPAD_LEFT;
            case EID_KEY_RIGHT -> KeyEvent.KEYCODE_DPAD_RIGHT;
            case EID_KEY_PRTSCR -> KeyEvent.KEYCODE_SYSRQ;
            case EID_KEY_SCRLCK -> KeyEvent.KEYCODE_SCROLL_LOCK;
            case EID_KEY_PAUSE -> KeyEvent.KEYCODE_BREAK;
            case EID_KEY_1 -> fn ? KeyEvent.KEYCODE_F1 : KeyEvent.KEYCODE_1;
            case EID_KEY_2 -> fn ? KeyEvent.KEYCODE_F2 : KeyEvent.KEYCODE_2;
            case EID_KEY_3 -> fn ? KeyEvent.KEYCODE_F3 : KeyEvent.KEYCODE_3;
            case EID_KEY_4 -> fn ? KeyEvent.KEYCODE_F4 : KeyEvent.KEYCODE_4;
            case EID_KEY_5 -> fn ? KeyEvent.KEYCODE_F5 : KeyEvent.KEYCODE_5;
            case EID_KEY_6 -> fn ? KeyEvent.KEYCODE_F6 : KeyEvent.KEYCODE_6;
            case EID_KEY_7 -> fn ? KeyEvent.KEYCODE_F7 : KeyEvent.KEYCODE_7;
            case EID_KEY_8 -> fn ? KeyEvent.KEYCODE_F8 : KeyEvent.KEYCODE_8;
            case EID_KEY_9 -> fn ? KeyEvent.KEYCODE_F9 : KeyEvent.KEYCODE_9;
            case EID_KEY_0 -> fn ? KeyEvent.KEYCODE_F10 : KeyEvent.KEYCODE_0;
            case EID_KEY_F11 -> KeyEvent.KEYCODE_F11;
            case EID_KEY_F12 -> KeyEvent.KEYCODE_F12;
            default -> 0;
        };
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        rect.set(2, 2, width - 2, height - 2);

        // Draw background
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(isPressed ? getPressedColor() : getDefaultColor());
        canvas.drawRoundRect(rect, 10, 10, paint);

        // Draw border
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setStrokeWidth(getDefaultStrokeWidth());
        canvas.drawRoundRect(rect, 10, 10, paint);

        // Draw label
        String label = getLabel();
        if (!label.isEmpty()) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(applyOpacity(Color.WHITE));
            paint.setTextSize(height * 0.4f);
            paint.setTextAlign(Paint.Align.CENTER);

            float yOffset = (paint.descent() + paint.ascent()) / 2;
            canvas.drawText(label, width / 2.0f, (height / 2.0f) - yOffset, paint);
        }
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        if (elementId == EID_KEY_FN) {
            handleFnTouch(event);
            return true;
        }

        int keyCode = getAndroidKeyCode();
        if (keyCode == 0) return false;

        short scancode = virtualController.getKeyboardTranslator().translate(keyCode, -1);

        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                isPressed = true;
                virtualController.sendKeyboardInput(scancode, true);
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                isPressed = false;
                virtualController.sendKeyboardInput(scancode, false);
                invalidate();
                return true;
            }
        }
        return false;
    }

    private void handleFnTouch(MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                isPressed = true;
                virtualController.setFnPressed(true);
                invalidate();
            }
            case MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                isPressed = false;
                virtualController.setFnPressed(false);
                invalidate();
            }
        }
    }
}
