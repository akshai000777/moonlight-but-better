/**
 * Created by Karim Mreisi.
 * Modified for Custom Touchpad Mode support.
 */

package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;

public class RightAnalogStick extends AnalogStick {

    private final Paint paint = new Paint();
    private float lastTouchX = 0f;
    private float lastTouchY = 0f;
    private boolean isDragging = false;

    public RightAnalogStick(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        paint.setAntiAlias(true);
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        // If touchpad mode is enabled, draw a subtle touchpad rectangle area
        if (virtualController.isRightTouchpadMode()) {
            int width = getWidth();
            int height = getHeight();
            
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(applyOpacity(0x33888888)); // translucent background
            canvas.drawRect(0, 0, width, height, paint);

            paint.setStyle(Paint.Style.STROKE);
            paint.setColor(applyOpacity(Color.WHITE));
            paint.setStrokeWidth(getDefaultStrokeWidth() / 2.0f);
            canvas.drawRect(0, 0, width, height, paint);

            paint.setStyle(Paint.Style.FILL);
            paint.setColor(applyOpacity(Color.WHITE));
            paint.setTextSize(Math.min(width, height) * 0.15f);
            paint.setTextAlign(Paint.Align.CENTER);
            float yOffset = (paint.descent() + paint.ascent()) / 2;
            canvas.drawText("TOUCHPAD", width / 2.0f, (height / 2.0f) - yOffset, paint);
        } else {
            // Draw standard analog stick from parent
            super.onElementDraw(canvas);
        }
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        if (virtualController.isRightTouchpadMode()) {
            float currentX = event.getX();
            float currentY = event.getY();

            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    lastTouchX = currentX;
                    lastTouchY = currentY;
                    isDragging = true;
                    return true;

                case MotionEvent.ACTION_MOVE:
                    if (isDragging) {
                        float deltaX = currentX - lastTouchX;
                        float deltaY = currentY - lastTouchY;

                        // Pass movement deltas directly to mouse handler
                        virtualController.handleRightTouchpadDelta(deltaX, deltaY);

                        lastTouchX = currentX;
                        lastTouchY = currentY;
                    }
                    return true;

                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    isDragging = false;
                    return true;
            }
            return false;
        } else {
            // Use standard analog stick touch handling from parent
            return super.onElementTouchEvent(event);
        }
    }
}
