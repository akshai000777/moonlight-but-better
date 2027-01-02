/**
 * Created by Karim Mreisi.
 */

package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;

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

    private int labelColor() {
        return switch (elementId) {
            case EID_A -> AetherTheme.SUCCESS;
            case EID_B -> AetherTheme.DANGER;
            case EID_X -> AetherTheme.PRIMARY;
            case EID_Y -> AetherTheme.WARNING;
            case EID_GDB -> AetherTheme.SUCCESS;
            default -> AetherTheme.ON_SURFACE;
        };
    }

    private final RectF shadowBounds = new RectF();

    @Override
    protected void onElementDraw(Canvas canvas) {
        float width = getWidth();
        float height = getHeight();
        float centerX = width / 2.0f;
        float centerY = height / 2.0f;
        float radius = Math.min(width, height) / 2.0f;

        // Frosted glass well behind the keycap
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0x55101419));
        canvas.drawCircle(centerX, centerY, radius, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.6f);
        paint.setColor(applyOpacity(0x3DFFFFFF));
        canvas.drawCircle(centerX, centerY, radius, paint);

        // Convex keycap
        float capRadius = radius * 0.84f;
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(isPressed ? getPressedColor() : getDefaultColor());
        canvas.drawCircle(centerX, centerY, capRadius, paint);

        // Specular highlight (upper-left) gives the cap its convex look
        paint.setColor(applyOpacity(isPressed ? 0x22FFFFFF : 0x38FFFFFF));
        canvas.drawCircle(centerX - capRadius * 0.28f, centerY - capRadius * 0.32f,
                capRadius * 0.48f, paint);

        // Rim light
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * (isPressed ? 1.6f : 0.8f));
        paint.setColor(applyOpacity(isPressed ? AetherTheme.PRIMARY : 0x66FFFFFF));
        canvas.drawCircle(centerX, centerY, capRadius, paint);

        // Cyan underglow while held
        if (isPressed) {
            paint.setStrokeWidth(getDefaultStrokeWidth() * 2.4f);
            paint.setColor(applyOpacity(0x5538E1FF));
            canvas.drawCircle(centerX, centerY, capRadius * 1.04f, paint);
        }

        // Label
        String text = getButtonText();
        if (!text.isEmpty()) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(applyOpacity(labelColor()));
            paint.setTypeface(AetherTheme.display());
            paint.setTextAlign(Paint.Align.CENTER);
            paint.setTextSize(capRadius * 1.05f);
            float maxWidth = capRadius * 1.55f;
            while (paint.measureText(text) > maxWidth && paint.getTextSize() > 10f) {
                paint.setTextSize(paint.getTextSize() * 0.9f);
            }
            float yOffset = (paint.descent() + paint.ascent()) / 2;
            canvas.drawText(text, centerX, centerY - yOffset, paint);
            paint.setTypeface(null);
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