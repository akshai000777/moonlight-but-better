/**
 * Created by Karim Mreisi.
 */

package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;

import java.util.ArrayList;
import java.util.List;

public class AnalogStick extends VirtualControllerElement {

    private final Paint paint = new Paint();
    private final List<AnalogStickListener> listeners = new ArrayList<>();
    
    private float stickX = 0f;
    private float stickY = 0f;
    private long lastDownTime = 0;
    private static final long DOUBLE_TAP_TIMEOUT = 300;

    public interface AnalogStickListener {
        void onMovement(float x, float y);
        void onClick();
        void onDoubleClick();
        void onRevoke();
    }

    public AnalogStick(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        paint.setAntiAlias(true);
    }

    public void addAnalogStickListener(AnalogStickListener listener) {
        listeners.add(listener);
    }

    private void notifyOnMovement(float x, float y) {
        for (AnalogStickListener listener : listeners) {
            listener.onMovement(x, y);
        }
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        float centerX = width / 2.0f;
        float centerY = height / 2.0f;
        float maxRadius = Math.min(width, height) / 2.0f;
        if (maxRadius <= 0) {
            return;
        }

        // Recessed well
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0x4D101419));
        canvas.drawCircle(centerX, centerY, maxRadius - 2, paint);

        // Hairline rim
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.7f);
        paint.setColor(applyOpacity(0x3DFFFFFF));
        canvas.drawCircle(centerX, centerY, maxRadius - 3, paint);

        // Cyan RGB ring (brighter while the stick is deflected)
        boolean deflected = Math.hypot(stickX, stickY) > maxRadius * 0.08f;
        paint.setStrokeWidth(getDefaultStrokeWidth() * (deflected ? 1.3f : 0.9f));
        paint.setColor(applyOpacity(deflected ? 0xCC38E1FF : 0x7738E1FF));
        canvas.drawCircle(centerX, centerY, maxRadius - 3, paint);

        if (deflected) {
            paint.setStrokeWidth(getDefaultStrokeWidth() * 2.6f);
            paint.setColor(applyOpacity(0x3338E1FF));
            canvas.drawCircle(centerX, centerY, maxRadius - 3, paint);
        }

        // Outer deadzone ticks
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.5f);
        paint.setColor(applyOpacity(0x33FFFFFF));
        float tickRadius = maxRadius * 0.78f;
        for (int i = 0; i < 4; i++) {
            double angle = Math.PI / 2 * i;
            float x1 = centerX + (float) Math.cos(angle) * tickRadius;
            float y1 = centerY + (float) Math.sin(angle) * tickRadius;
            float x2 = centerX + (float) Math.cos(angle) * (maxRadius - 6);
            float y2 = centerY + (float) Math.sin(angle) * (maxRadius - 6);
            canvas.drawLine(x1, y1, x2, y2, paint);
        }

        // Sculpted dome thumb cap
        float domeRadius = maxRadius * 0.52f;
        float domeX = centerX + stickX * 0.82f;
        float domeY = centerY + stickY * 0.82f;

        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0x88000000));
        canvas.drawCircle(domeX, domeY + domeRadius * 0.12f, domeRadius, paint);

        paint.setColor(applyOpacity(normalColor));
        canvas.drawCircle(domeX, domeY, domeRadius, paint);

        // Specular top light
        paint.setColor(applyOpacity(0x33FFFFFF));
        canvas.drawCircle(domeX - domeRadius * 0.26f, domeY - domeRadius * 0.30f,
                domeRadius * 0.52f, paint);

        // Concave textured centre
        paint.setColor(applyOpacity(0x66101419));
        canvas.drawCircle(domeX, domeY, domeRadius * 0.52f, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(getDefaultStrokeWidth() * 0.6f);
        paint.setColor(applyOpacity(0x55FFFFFF));
        canvas.drawCircle(domeX, domeY, domeRadius, paint);
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        int width = getWidth();
        int height = getHeight();
        float centerX = width / 2.0f;
        float centerY = height / 2.0f;
        float maxRadius = Math.min(width, height) / 2.0f;

        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                long now = System.currentTimeMillis();
                if (now - lastDownTime < DOUBLE_TAP_TIMEOUT) {
                    for (AnalogStickListener listener : listeners) {
                        listener.onDoubleClick();
                    }
                }
                lastDownTime = now;
                
                for (AnalogStickListener listener : listeners) {
                    listener.onClick();
                }
                // Fall through to ACTION_MOVE logic
            case MotionEvent.ACTION_MOVE:
                float dx = event.getX() - centerX;
                float dy = event.getY() - centerY;
                float distance = (float) Math.hypot(dx, dy);

                if (distance > maxRadius) {
                    dx = (dx / distance) * maxRadius;
                    dy = (dy / distance) * maxRadius;
                }

                stickX = dx;
                stickY = dy;

                // Normalize: X+ is Right, Y+ is Down (Negate Y later for Controller Up)
                notifyOnMovement(dx / maxRadius, dy / maxRadius);
                invalidate();
                return true;

            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                stickX = 0f;
                stickY = 0f;
                notifyOnMovement(0, 0);
                for (AnalogStickListener listener : listeners) {
                    listener.onRevoke();
                }
                invalidate();
                return true;
        }
        return false;
    }
}
