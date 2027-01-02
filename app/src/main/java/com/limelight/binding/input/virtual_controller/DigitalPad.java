package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;

public class DigitalPad extends VirtualControllerElement {

    private final Paint paint = new Paint();
    private boolean upPressed, downPressed, leftPressed, rightPressed;

    public DigitalPad(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        paint.setAntiAlias(true);
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        float centerX = width / 2.0f;
        float centerY = height / 2.0f;
        float radius = Math.min(width, height) / 2.0f;

        // Frosted glass plate behind the cross
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0x40101419));
        canvas.drawCircle(centerX, centerY, radius, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.6f);
        paint.setColor(applyOpacity(0x33FFFFFF));
        canvas.drawCircle(centerX, centerY, radius, paint);

        float armLength = radius * 0.86f;
        float armWidth = radius * 0.5f;
        float corner = armWidth * 0.34f;

        drawArm(canvas, centerX - armWidth / 2f, centerY - armLength,
                centerX + armWidth / 2f, centerY, corner, upPressed);
        drawArm(canvas, centerX - armWidth / 2f, centerY,
                centerX + armWidth / 2f, centerY + armLength, corner, downPressed);
        drawArm(canvas, centerX - armLength, centerY - armWidth / 2f,
                centerX, centerY + armWidth / 2f, corner, leftPressed);
        drawArm(canvas, centerX, centerY - armWidth / 2f,
                centerX + armLength, centerY + armWidth / 2f, corner, rightPressed);

        // Centre pivot
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0x66101419));
        canvas.drawCircle(centerX, centerY, armWidth * 0.30f, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.5f);
        paint.setColor(applyOpacity(0x55FFFFFF));
        canvas.drawCircle(centerX, centerY, armWidth * 0.30f, paint);
    }

    private void drawArm(Canvas canvas, float left, float top, float right, float bottom,
                         float corner, boolean pressed) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(pressed ? getPressedColor() : getDefaultColor());
        canvas.drawRoundRect(left, top, right, bottom, corner, corner, paint);

        paint.setColor(applyOpacity(pressed ? 0x33FFFFFF : 0x26FFFFFF));
        canvas.drawRoundRect(left + 2f, top + 2f, right - 2f, bottom - 2f, corner, corner, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.5f);
        paint.setColor(applyOpacity(pressed ? AetherTheme.PRIMARY : 0x44FFFFFF));
        canvas.drawRoundRect(left, top, right, bottom, corner, corner, paint);
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        float x = event.getX() - getWidth() / 2.0f;
        float y = event.getY() - getHeight() / 2.0f;
        float radius = Math.min(getWidth(), getHeight()) / 2.0f;

        if (event.getActionMasked() == MotionEvent.ACTION_UP || event.getActionMasked() == MotionEvent.ACTION_CANCEL) {
            updateDPad(false, false, false, false);
            return true;
        }

        // Simple D-pad logic: if touch is far enough from center, trigger direction
        boolean u = y < -radius * 0.2f;
        boolean d = y > radius * 0.2f;
        boolean l = x < -radius * 0.2f;
        boolean r = x > radius * 0.2f;

        updateDPad(u, d, l, r);
        return true;
    }

    private void updateDPad(boolean u, boolean d, boolean l, boolean r) {
        if (u != upPressed) {
            upPressed = u;
            virtualController.setUpPressed(u);
        }
        if (d != downPressed) {
            downPressed = d;
            virtualController.setDownPressed(d);
        }
        if (l != leftPressed) {
            leftPressed = l;
            virtualController.setLeftPressed(l);
        }
        if (r != rightPressed) {
            rightPressed = r;
            virtualController.setRightPressed(r);
        }
        invalidate();
    }
}
