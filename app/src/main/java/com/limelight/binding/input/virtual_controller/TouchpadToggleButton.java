package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;

public class TouchpadToggleButton extends VirtualControllerElement {

    private final Paint paint = new Paint();

    public TouchpadToggleButton(VirtualController controller, Context context, int elementId) {
        super(controller, context, elementId);
        paint.setAntiAlias(true);
    }

    @Override
    protected void onElementDraw(Canvas canvas) {
        int width = getWidth();
        int height = getHeight();
        float radius = Math.min(width, height) / 2.0f;

        boolean active = virtualController.isRightTouchpadMode();

        // Draw outer circular button background
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(active ? getPressedColor() : getDefaultColor());
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw button border
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setStrokeWidth(getDefaultStrokeWidth());
        canvas.drawCircle(width / 2.0f, height / 2.0f, radius - 2, paint);

        // Draw centered button text label
        String text = active ? "TOUCH" : "STICK";
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(applyOpacity(Color.WHITE));
        paint.setTextSize(radius * 0.5f);
        paint.setTextAlign(Paint.Align.CENTER);

        float yOffset = (paint.descent() + paint.ascent()) / 2;
        canvas.drawText(text, width / 2.0f, (height / 2.0f) - yOffset, paint);
    }

    @Override
    public boolean onElementTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            virtualController.setRightTouchpadMode(!virtualController.isRightTouchpadMode());
            invalidate();
            return true;
        }
        return true;
    }
}
