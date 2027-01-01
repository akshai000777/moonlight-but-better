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

        // Draw background
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(getDefaultColor());
        canvas.drawCircle(centerX, centerY, radius - 2, paint);

        // Draw border
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setStrokeWidth(getDefaultStrokeWidth());
        canvas.drawCircle(centerX, centerY, radius - 2, paint);

        // Draw DPAD text
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setTextSize(radius * 0.4f);
        paint.setTextAlign(Paint.Align.CENTER);
        float yOffset = (paint.descent() + paint.ascent()) / 2;
        canvas.drawText("DPAD", centerX, centerY - yOffset, paint);

        // Draw directional indicators
        paint.setTextSize(radius * 0.3f);
        canvas.drawText("U", centerX, radius * 0.3f, paint);
        canvas.drawText("D", centerX, height - radius * 0.1f, paint);
        canvas.drawText("L", radius * 0.3f, centerY - yOffset, paint);
        canvas.drawText("R", width - radius * 0.3f, centerY - yOffset, paint);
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
