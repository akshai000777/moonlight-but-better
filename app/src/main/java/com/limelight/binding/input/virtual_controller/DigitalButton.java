/**
 * Created by Karim Mreisi.
 */

package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;

import android.view.MotionEvent;

public class DigitalButton extends VirtualControllerElement {

    private final Paint paint = new Paint();
    private boolean isPressed = false;

    public DigitalButton(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        paint.setAntiAlias(true);
    }

    private String getButtonText() {
        return switch (elementId) {
            case EID_A -> "A";
            case EID_B -> "B";
            case EID_X -> "X";
            case EID_Y -> "Y";
            case EID_LB -> "LB";
            case EID_RB -> "RB";
            case EID_LT -> "LT";
            case EID_RT -> "RT";
            case EID_BACK -> "VIEW";
            case EID_START -> "MENU";
            case EID_LSB -> "L3";
            case EID_RSB -> "R3";
            case EID_GDB -> "XBOX";
            default -> "";
        };
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        float radius = Math.min(width, height) / 2.0f;

        // Draw outer circular button background
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(isPressed ? getPressedColor() : getDefaultColor());
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw button border
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setStrokeWidth(getDefaultStrokeWidth());
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw centered button text label
        String text = getButtonText();
        if (!text.isEmpty()) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(applyOpacity(Color.WHITE));
            paint.setTextSize(radius * 0.8f);
            paint.setTextAlign(Paint.Align.CENTER);

            float yOffset = (paint.descent() + paint.ascent()) / 2;
            canvas.drawText(text, width / 2.0f, (height / 2.0f) - yOffset, paint);
        }
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN:
                isPressed = true;
                sendButtonState(true);
                invalidate();
                return true;

            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_UP:
            case MotionEvent.ACTION_CANCEL:
                isPressed = false;
                sendButtonState(false);
                invalidate();
                return true;
        }
        return false;
    }

    private void sendButtonState(boolean pressed) {
        switch (elementId) {
            case EID_A -> virtualController.setAPressed(pressed);
            case EID_B -> virtualController.setBPressed(pressed);
            case EID_X -> virtualController.setXPressed(pressed);
            case EID_Y -> virtualController.setYPressed(pressed);
            case EID_LB -> virtualController.setLBPressed(pressed);
            case EID_RB -> virtualController.setRBPressed(pressed);
            case EID_LT -> virtualController.setLTPressed(pressed);
            case EID_RT -> virtualController.setRTPressed(pressed);
            case EID_BACK -> virtualController.setBackPressed(pressed);
            case EID_START -> virtualController.setStartPressed(pressed);
            case EID_GDB -> virtualController.setGuidePressed(pressed);
            case EID_LSB -> virtualController.setL3Pressed(pressed);
            case EID_RSB -> virtualController.setR3Pressed(pressed);
        }
    }
}