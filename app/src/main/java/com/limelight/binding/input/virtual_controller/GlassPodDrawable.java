package com.limelight.binding.input.virtual_controller;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;

/**
 * Background drawable for glass pods/buttons: frosted fill, hairline border, specular highlight
 * and an optional cyan "active" state with a glowing rim.
 */
public class GlassPodDrawable extends Drawable {
    private final RectF bounds = new RectF();
    private final float radius;
    private boolean active;
    private boolean pressed;
    private int tint = AetherTheme.SURFACE_CONTAINER;

    public GlassPodDrawable(float radius) {
        this.radius = radius;
    }

    public void setActive(boolean active) {
        if (this.active != active) {
            this.active = active;
            invalidateSelf();
        }
    }

    public boolean isActive() {
        return active;
    }

    public void setTint(int tint) {
        this.tint = tint;
        invalidateSelf();
    }

    public void setPressedState(boolean pressed) {
        if (this.pressed != pressed) {
            this.pressed = pressed;
            invalidateSelf();
        }
    }

    @Override
    public void draw(Canvas canvas) {
        Rect b = getBounds();
        if (b.isEmpty()) {
            return;
        }
        bounds.set(b.left, b.top, b.right, b.bottom);

        if (active) {
            AetherTheme.drawActiveGlass(canvas, bounds, radius);
        } else {
            AetherTheme.drawGlass(canvas, bounds, radius, tint, pressed ? 0.9f : 0.72f,
                    pressed ? 0.22f : 0.08f);
        }
    }

    @Override
    public void setAlpha(int alpha) {
        // Alpha is baked into the painting colours.
    }

    @Override
    public void setColorFilter(ColorFilter colorFilter) {
        // No colour filter support needed.
    }

    @Override
    public int getOpacity() {
        return PixelFormat.TRANSLUCENT;
    }
}
