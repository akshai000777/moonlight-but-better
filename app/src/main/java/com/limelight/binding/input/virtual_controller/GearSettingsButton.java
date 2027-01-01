package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;
import android.view.View;

public class GearSettingsButton extends VirtualControllerElement {

    private final Paint paint = new Paint();

    public GearSettingsButton(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        this.layoutMode = VirtualController.LayoutMode.Always;
        paint.setAntiAlias(true);
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        float radius = Math.min(width, height) / 2.0f;

        // Draw background circle
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(0xCC444444));
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw border circle
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setStrokeWidth(getDefaultStrokeWidth());
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw label indicating current toggle state
        boolean isKeyboard = virtualController.getLayoutMode() == VirtualController.LayoutMode.Keyboard;
        String text = isKeyboard ? "GAME" : "KEYS";

        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setTextSize(radius * 0.5f);
        paint.setTextAlign(Paint.Align.CENTER);

        float yOffset = (paint.descent() + paint.ascent()) / 2;
        canvas.drawText(text, width / 2.0f, (height / 2.0f) - yOffset, paint);
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        // Gear button should never be moved or resized.
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            performClick();
        }
        return onElementTouchEvent(event);
    }

    @Override
    public boolean performClick() {
        super.performClick();
        return true;
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            // Simply toggle between Gamepad and Keyboard mode
            if (virtualController.getLayoutMode() == VirtualController.LayoutMode.Keyboard) {
                virtualController.setLayoutMode(VirtualController.LayoutMode.Gamepad);
            } else {
                virtualController.setLayoutMode(VirtualController.LayoutMode.Keyboard);
            }
            invalidate();
            if (getParent() instanceof View view) {
                view.invalidate();
            }
            return true;
        }
        return true;
    }
}
