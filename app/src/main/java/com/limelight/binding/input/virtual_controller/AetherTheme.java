package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.HapticFeedbackConstants;
import android.view.View;

/**
 * AetherStream design tokens: palette, metrics, type and the shared "frosted glass" painter
 * used by the restyled control overlay, the skeuomorphic keyboard deck and the 3D controller.
 */
public final class AetherTheme {
    // Palette
    public static final int SCRIM              = 0xFF07090D;
    public static final int SURFACE            = 0xFF12161E;
    public static final int SURFACE_CONTAINER  = 0xFF181C24;
    public static final int SURFACE_HIGH       = 0xFF2C3039;
    public static final int ON_SURFACE         = 0xFFF2F6FF;
    public static final int ON_SURFACE_VARIANT = 0xFF9AA7BD;
    public static final int OUTLINE            = 0xFF434750;
    public static final int PRIMARY            = 0xFF38E1FF;
    public static final int ON_PRIMARY         = 0xFF001F25;
    public static final int SECONDARY          = 0xFF7B5CFF;
    public static final int SUCCESS            = 0xFF35E39B;
    public static final int WARNING            = 0xFFFFB020;
    public static final int DANGER             = 0xFFFF5470;

    // Metrics (dp)
    public static final float RADIUS_SM = 12f;
    public static final float RADIUS_MD = 20f;
    public static final float RADIUS_LG = 28f;
    public static final float RADIUS_XL = 36f;
    public static final float TOUCH_MIN_DP = 48f;

    // Motion (ms)
    public static final long PRESS_MS = 120L;
    public static final long PANEL_MS = 240L;

    private static final Paint FILL = new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final Paint STROKE = new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final RectF SCRATCH = new RectF();

    private AetherTheme() {
    }

    public static float dp(Context context, float value) {
        return value * context.getResources().getDisplayMetrics().density;
    }

    public static float sp(Context context, float value) {
        return value * context.getResources().getDisplayMetrics().scaledDensity;
    }

    public static Typeface display() {
        return Typeface.create("sans-serif-medium", Typeface.NORMAL);
    }

    public static Typeface body() {
        return Typeface.create("sans-serif", Typeface.NORMAL);
    }

    public static Typeface mono() {
        return Typeface.create("monospace", Typeface.BOLD);
    }

    /** Replaces the alpha channel of {@code color} with {@code alpha} (0..1). */
    public static int alpha(int color, float alpha) {
        int a = (int) (Color.alpha(color) * Math.max(0f, Math.min(1f, alpha)));
        return (a << 24) | (color & 0x00FFFFFF);
    }

    /**
     * Frosted glass panel: translucent fill, hairline light border and a specular top highlight.
     */
    public static void drawGlass(Canvas canvas, RectF bounds, float radius, int tint,
                                 float fillAlpha, float borderAlpha) {
        FILL.setStyle(Paint.Style.FILL);
        FILL.setColor(alpha(tint, fillAlpha));
        canvas.drawRoundRect(bounds, radius, radius, FILL);

        STROKE.setStyle(Paint.Style.STROKE);
        STROKE.setStrokeWidth(Math.max(1f, radius * 0.04f));
        STROKE.setColor(alpha(Color.WHITE, borderAlpha));
        canvas.drawRoundRect(bounds, radius, radius, STROKE);

        // Specular top highlight
        STROKE.setStrokeWidth(Math.max(1f, radius * 0.03f));
        STROKE.setColor(alpha(Color.WHITE, borderAlpha * 1.4f));
        SCRATCH.set(bounds.left + radius * 0.45f, bounds.top + STROKE.getStrokeWidth(),
                bounds.right - radius * 0.45f, bounds.top + STROKE.getStrokeWidth() * 2f);
        canvas.drawRoundRect(SCRATCH, radius * 0.4f, radius * 0.4f, STROKE);
    }

    /** Active glass pod: cyan tinted fill, glowing rim. */
    public static void drawActiveGlass(Canvas canvas, RectF bounds, float radius) {
        FILL.setStyle(Paint.Style.FILL);
        FILL.setColor(alpha(PRIMARY, 0.16f));
        canvas.drawRoundRect(bounds, radius, radius, FILL);

        STROKE.setStyle(Paint.Style.STROKE);
        STROKE.setStrokeWidth(Math.max(1f, radius * 0.05f));
        STROKE.setColor(alpha(PRIMARY, 0.55f));
        canvas.drawRoundRect(bounds, radius, radius, STROKE);
    }

    public static void haptic(View view) {
        view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY,
                HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING);
    }

    public static void haptic(View view, boolean enabled) {
        if (enabled) {
            haptic(view);
        }
    }

    /** Vertical two-tone fill used by skinned surfaces (gamepad chassis, keyboard deck). */
    public static void drawVerticalFill(Canvas canvas, RectF bounds, float radius,
                                        int topColor, int bottomColor) {
        FILL.setStyle(Paint.Style.FILL);
        FILL.setShader(new android.graphics.LinearGradient(
                bounds.left, bounds.top, bounds.left, bounds.bottom,
                topColor, bottomColor, android.graphics.Shader.TileMode.CLAMP));
        canvas.drawRoundRect(bounds, radius, radius, FILL);
        FILL.setShader(null);
    }

    /** Convex keycap / button cap with a specular top bevel. */
    public static void drawConvexCap(Canvas canvas, RectF bounds, float radius,
                                     int faceTop, int faceBottom, boolean glow) {
        drawVerticalFill(canvas, bounds, radius, faceTop, faceBottom);

        STROKE.setStyle(Paint.Style.STROKE);
        STROKE.setStrokeWidth(Math.max(1f, radius * 0.12f));
        STROKE.setColor(alpha(Color.WHITE, glow ? 0.35f : 0.20f));
        canvas.drawRoundRect(bounds, radius, radius, STROKE);

        if (glow) {
            STROKE.setStrokeWidth(Math.max(2f, radius * 0.16f));
            STROKE.setColor(alpha(PRIMARY, 0.45f));
            canvas.drawRoundRect(bounds, radius, radius, STROKE);
        }
    }
}
