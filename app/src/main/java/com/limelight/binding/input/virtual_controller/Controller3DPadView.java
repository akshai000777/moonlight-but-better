package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.util.SparseArray;
import android.view.MotionEvent;
import android.view.View;

/**
 * Photoreal-style 3D controller overlay.
 *
 * Two layouts share one canvas renderer:
 * <ul>
 *     <li>{@link #MODE_FULL} - a full gamepad: sticks, d-pad, ABXY diamond, bumpers/triggers.</li>
 *     <li>{@link #MODE_DRIVING} - a driving rig: steering wheel, throttle/brake pedals, gear
 *     paddles, handbrake and a look-around swipe zone.</li>
 * </ul>
 * Every control writes straight into Moonlight's virtual controller, so input reaches the host
 * exactly like the stock on-screen controls.
 */
public class Controller3DPadView extends View {
    public static final int MODE_FULL = 0;
    public static final int MODE_DRIVING = 1;

    private static final int CONTROL_NONE = 0;
    private static final int CONTROL_LSTICK = 1;
    private static final int CONTROL_RSTICK = 2;
    private static final int CONTROL_DPAD = 3;
    private static final int CONTROL_LT = 4;
    private static final int CONTROL_RT = 5;
    private static final int CONTROL_LB = 6;
    private static final int CONTROL_RB = 7;
    private static final int CONTROL_A = 8;
    private static final int CONTROL_B = 9;
    private static final int CONTROL_X = 10;
    private static final int CONTROL_Y = 11;
    private static final int CONTROL_VIEW = 12;
    private static final int CONTROL_GUIDE = 13;
    private static final int CONTROL_MENU = 14;
    private static final int CONTROL_WHEEL = 15;
    private static final int CONTROL_BRAKE = 16;
    private static final int CONTROL_THROTTLE = 17;
    private static final int CONTROL_GEAR_UP = 18;
    private static final int CONTROL_GEAR_DOWN = 19;
    private static final int CONTROL_HANDBRAKE = 20;
    private static final int CONTROL_HORN = 21;
    private static final int CONTROL_LOOK = 22;

    private static class Pointer {
        int control = CONTROL_NONE;
        float lastX;
        float lastY;
        boolean downSent;
    }

    private final VirtualController controller;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final SparseArray<Pointer> pointers = new SparseArray<>();

    private int mode = MODE_FULL;
    private int skinTopColor = 0xFF252A34;
    private int skinBottomInt = 0xFF0D1016;
    private int skinAccent = AetherTheme.PRIMARY;
    private float scale = 1f;
    private boolean hapticsEnabled = true;

    // Geometry (computed in onSizeChanged)
    private final RectF chassis = new RectF();
    private final RectF leftTrigger = new RectF();
    private final RectF rightTrigger = new RectF();
    private final RectF leftBumper = new RectF();
    private final RectF rightBumper = new RectF();
    private final RectF viewPod = new RectF();
    private final RectF guidePod = new RectF();
    private final RectF menuPod = new RectF();
    private final RectF brakePedal = new RectF();
    private final RectF throttlePedal = new RectF();
    private final RectF gearUp = new RectF();
    private final RectF gearDown = new RectF();
    private final RectF handbrake = new RectF();
    private final RectF lookZone = new RectF();

    private float leftStickX;
    private float leftStickY;
    private float leftStickRadius;
    private float rightStickX;
    private float rightStickY;
    private float rightStickRadius;
    private float dpadX;
    private float dpadY;
    private float dpadRadius;
    private float buttonRadius;
    private float abxyX;
    private float abxyY;
    private float abxySpacing;
    private float wheelX;
    private float wheelY;
    private float wheelRadius;
    private float wheelRim;

    // Live state
    private float leftStickDx;
    private float leftStickDy;
    private float rightStickDx;
    private float rightStickDy;
    private float steering;
    private float throttleValue;
    private float brakeValue;
    private boolean hornPressed;

    public Controller3DPadView(Context context, VirtualController controller) {
        super(context);
        this.controller = controller;
        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextAlign(Paint.Align.CENTER);
        setClickable(true);
        setFocusable(false);
        applySkin(AetherSettings.controllerSkin(context));
        scale = Math.max(0.75f, Math.min(1.15f, AetherSettings.controllerScale(context) / 100f));
        hapticsEnabled = AetherSettings.isHapticsEnabled(context);
    }

    public void setMode(int mode) {
        if (this.mode == mode) {
            return;
        }
        releaseAll();
        this.mode = mode;
        if (mode == MODE_FULL) {
            steering = 0f;
            throttleValue = 0f;
            brakeValue = 0f;
            controller.getControllerInputContext().leftTrigger = 0;
            controller.getControllerInputContext().rightTrigger = 0;
            controller.sendControllerInputContext();
        } else {
            controller.getControllerInputContext().leftStickX = 0;
            controller.getControllerInputContext().leftStickY = 0;
            controller.getControllerInputContext().rightStickX = 0;
            controller.getControllerInputContext().rightStickY = 0;
            controller.sendControllerInputContext();
        }
        invalidate();
    }

    public int getMode() {
        return mode;
    }

    public void applySkin(String skin) {
        if (AetherSettings.SKIN_MIDNIGHT.equals(skin)) {
            skinTopColor = 0xFF1A1F36;
            skinBottomInt = 0xFF070914;
            skinAccent = AetherTheme.SECONDARY;
        } else if (AetherSettings.SKIN_WHITE.equals(skin)) {
            skinTopColor = 0xFFE2E7F0;
            skinBottomInt = 0xFF8D97A8;
            skinAccent = AetherTheme.PRIMARY;
        } else if (AetherSettings.SKIN_GLASS.equals(skin)) {
            skinTopColor = 0xCC1A2130;
            skinBottomInt = 0x99070A12;
            skinAccent = AetherTheme.PRIMARY;
        } else {
            skinTopColor = 0xFF252A34;
            skinBottomInt = 0xFF0D1016;
            skinAccent = AetherTheme.PRIMARY;
        }
        invalidate();
    }

    public void setScalePercent(int percent) {
        scale = Math.max(0.75f, Math.min(1.15f, percent / 100f));
        invalidate();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);

        chassis.set(w * 0.05f, h * 0.33f, w * 0.95f, h * 0.98f);

        leftBumper.set(w * 0.11f, h * 0.275f, w * 0.27f, h * 0.335f);
        leftTrigger.set(w * 0.08f, h * 0.205f, w * 0.26f, h * 0.268f);
        rightBumper.set(w * 0.73f, h * 0.275f, w * 0.89f, h * 0.335f);
        rightTrigger.set(w * 0.74f, h * 0.205f, w * 0.92f, h * 0.268f);

        leftStickX = w * 0.20f;
        leftStickY = h * 0.62f;
        leftStickRadius = Math.min(w, h) * 0.105f;

        rightStickX = w * 0.80f;
        rightStickY = h * 0.74f;
        rightStickRadius = Math.min(w, h) * 0.105f;

        dpadX = w * 0.315f;
        dpadY = h * 0.82f;
        dpadRadius = Math.min(w, h) * 0.095f;

        abxyX = w * 0.685f;
        abxyY = h * 0.545f;
        abxySpacing = Math.min(w, h) * 0.062f;
        buttonRadius = Math.min(w, h) * 0.036f;

        float podRadius = Math.min(w, h) * 0.030f;
        float podY = h * 0.42f;
        viewPod.set(w * 0.44f - podRadius, podY - podRadius, w * 0.44f + podRadius, podY + podRadius);
        guidePod.set(w * 0.50f - podRadius, podY - podRadius, w * 0.50f + podRadius, podY + podRadius);
        menuPod.set(w * 0.56f - podRadius, podY - podRadius, w * 0.56f + podRadius, podY + podRadius);

        wheelX = w * 0.215f;
        wheelY = h * 0.68f;
        wheelRadius = Math.min(w * 0.19f, h * 0.30f);
        wheelRim = wheelRadius * 0.20f;

        brakePedal.set(w * 0.585f, h * 0.44f, w * 0.675f, h * 0.88f);
        throttlePedal.set(w * 0.705f, h * 0.36f, w * 0.795f, h * 0.88f);
        gearUp.set(w * 0.820f, h * 0.44f, w * 0.955f, h * 0.545f);
        gearDown.set(w * 0.820f, h * 0.565f, w * 0.955f, h * 0.670f);
        handbrake.set(w * 0.820f, h * 0.690f, w * 0.955f, h * 0.790f);
        lookZone.set(w * 0.560f, h * 0.20f, w * 0.955f, h * 0.335f);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);

        int save = canvas.save();
        canvas.scale(scale, scale, getWidth() / 2f, getHeight());
        if (mode == MODE_DRIVING) {
            drawDrivingRig(canvas);
        } else {
            drawFullController(canvas);
        }
        canvas.restoreToCount(save);
    }

    // ---------------------------------------------------------------- full controller

    private void drawFullController(Canvas canvas) {
        drawContactShadow(canvas, chassis);

        // Chassis
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(chassis.left, chassis.top, chassis.left, chassis.bottom,
                skinTopColor, skinBottomInt, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(chassis, chassis.height() * 0.22f, chassis.height() * 0.22f, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, getWidth() * 0.0025f));
        paint.setColor(0x33FFFFFF);
        canvas.drawRoundRect(chassis, chassis.height() * 0.22f, chassis.height() * 0.22f, paint);

        // Rubber grip shading on the outer edges
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(chassis.left, 0, chassis.left + getWidth() * 0.12f, 0,
                0x33FFFFFF, 0x00000000, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(new RectF(chassis.left, chassis.top, chassis.left + getWidth() * 0.12f,
                chassis.bottom), chassis.height() * 0.22f, chassis.height() * 0.22f, paint);
        paint.setShader(null);

        drawTrigger(canvas, leftTrigger, "LT", controller.getControllerInputContext().leftTrigger != 0);
        drawTrigger(canvas, leftBumper, "LB", false);
        drawTrigger(canvas, rightTrigger, "RT", controller.getControllerInputContext().rightTrigger != 0);
        drawTrigger(canvas, rightBumper, "RB", false);

        drawStick(canvas, leftStickX, leftStickY, leftStickRadius, leftStickDx, leftStickDy);
        drawStick(canvas, rightStickX, rightStickY, rightStickRadius, rightStickDx, rightStickDy);

        drawDpad(canvas);
        drawAbxy(canvas);
        drawCenterPods(canvas);
    }

    private void drawContactShadow(Canvas canvas, RectF bounds) {
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(bounds.centerX(), bounds.bottom,
                bounds.width() * 0.55f, 0x66000000, 0x00000000, Shader.TileMode.CLAMP));
        canvas.drawOval(new RectF(bounds.left + bounds.width() * 0.05f, bounds.bottom - bounds.height() * 0.10f,
                bounds.right - bounds.width() * 0.05f, bounds.bottom + bounds.height() * 0.10f), paint);
        paint.setShader(null);
    }

    private void drawTrigger(Canvas canvas, RectF bounds, String label, boolean pressed) {
        float radius = bounds.height() * 0.45f;
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(bounds.left, bounds.top, bounds.left, bounds.bottom,
                pressed ? 0xFF32414F : 0xFF323946, 0xFF161A22, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(bounds, radius, radius, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, getWidth() * 0.002f));
        paint.setColor(pressed ? AetherTheme.alpha(skinAccent, 0.9f) : 0x33FFFFFF);
        canvas.drawRoundRect(bounds, radius, radius, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(bounds.height() * 0.45f);
        textPaint.setColor(pressed ? skinAccent : AetherTheme.ON_SURFACE);
        canvas.drawText(label, bounds.centerX(),
                bounds.centerY() - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);
    }

    private void drawStick(Canvas canvas, float cx, float cy, float radius, float dx, float dy) {
        // Base well
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(cx, cy, radius,
                0xFF0A0D12, 0xFF151A24, Shader.TileMode.CLAMP));
        canvas.drawCircle(cx, cy, radius, paint);
        paint.setShader(null);

        // Cyan RGB ring
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(2f, radius * 0.06f));
        paint.setColor(AetherTheme.alpha(skinAccent, 0.85f));
        canvas.drawCircle(cx, cy, radius * 0.96f, paint);
        paint.setColor(AetherTheme.alpha(skinAccent, 0.20f));
        paint.setStrokeWidth(Math.max(4f, radius * 0.16f));
        canvas.drawCircle(cx, cy, radius * 0.96f, paint);

        // Dome
        float domeRadius = radius * 0.68f;
        float domeX = cx + dx * radius * 0.30f;
        float domeY = cy + dy * radius * 0.30f;
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(domeX - domeRadius * 0.3f, domeY - domeRadius * 0.4f,
                domeRadius * 1.4f, 0xFF2A303C, 0xFF11141B, Shader.TileMode.CLAMP));
        canvas.drawCircle(domeX, domeY, domeRadius, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, radius * 0.05f));
        paint.setColor(0x44FFFFFF);
        canvas.drawCircle(domeX, domeY, domeRadius, paint);

        // Concave center
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x66101419);
        canvas.drawCircle(domeX, domeY, domeRadius * 0.45f, paint);
    }

    private void drawDpad(Canvas canvas) {
        float armLength = dpadRadius * 0.92f;
        float armWidth = dpadRadius * 0.52f;

        RectF vertical = new RectF(dpadX - armWidth / 2f, dpadY - armLength,
                dpadX + armWidth / 2f, dpadY + armLength);
        RectF horizontal = new RectF(dpadX - armLength, dpadY - armWidth / 2f,
                dpadX + armLength, dpadY + armWidth / 2f);

        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(dpadX, dpadY - armLength, dpadX, dpadY + armLength,
                0xFF323946, 0xFF14181F, Shader.TileMode.CLAMP));
        float radius = armWidth * 0.40f;
        canvas.drawRoundRect(vertical, radius, radius, paint);
        canvas.drawRoundRect(horizontal, radius, radius, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, dpadRadius * 0.06f));
        paint.setColor(0x33FFFFFF);
        canvas.drawRoundRect(vertical, radius, radius, paint);
        canvas.drawRoundRect(horizontal, radius, radius, paint);

        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x66080A0E);
        canvas.drawCircle(dpadX, dpadY, armWidth * 0.22f, paint);
    }

    private void drawAbxy(Canvas canvas) {
        drawFaceButton(canvas, abxyX, abxyY - abxySpacing, "Y", AetherTheme.WARNING, false);
        drawFaceButton(canvas, abxyX - abxySpacing, abxyY, "X", AetherTheme.PRIMARY, false);
        drawFaceButton(canvas, abxyX + abxySpacing, abxyY, "B", AetherTheme.DANGER, false);
        drawFaceButton(canvas, abxyX, abxyY + abxySpacing, "A", AetherTheme.SUCCESS, false);
    }

    private void drawFaceButton(Canvas canvas, float cx, float cy, String label, int color,
                                boolean pressed) {
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(cx - buttonRadius * 0.3f, cy - buttonRadius * 0.4f,
                buttonRadius * 1.5f, 0xFF40485A, 0xFF0C0E13, Shader.TileMode.CLAMP));
        canvas.drawCircle(cx, cy, buttonRadius, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, buttonRadius * 0.10f));
        paint.setColor(pressed ? AetherTheme.alpha(color, 0.9f) : 0x44FFFFFF);
        canvas.drawCircle(cx, cy, buttonRadius, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(buttonRadius * 1.15f);
        textPaint.setColor(color);
        canvas.drawText(label, cx, cy - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);
    }

    private void drawCenterPods(Canvas canvas) {
        drawPodButton(canvas, viewPod, "V", false);
        drawPodButton(canvas, guidePod, "G", true);
        drawPodButton(canvas, menuPod, "M", false);
    }

    private void drawPodButton(Canvas canvas, RectF bounds, String label, boolean guide) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xFF14181F);
        canvas.drawCircle(bounds.centerX(), bounds.centerY(), bounds.width() / 2f, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, bounds.width() * 0.08f));
        paint.setColor(guide ? AetherTheme.alpha(skinAccent, 0.8f) : 0x33FFFFFF);
        canvas.drawCircle(bounds.centerX(), bounds.centerY(), bounds.width() / 2f, paint);

        textPaint.setTypeface(AetherTheme.mono());
        textPaint.setTextSize(bounds.width() * 0.42f);
        textPaint.setColor(guide ? skinAccent : AetherTheme.ON_SURFACE_VARIANT);
        canvas.drawText(label, bounds.centerX(),
                bounds.centerY() - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);
    }

    // ---------------------------------------------------------------- driving rig

    private void drawDrivingRig(Canvas canvas) {
        drawWheel(canvas);
        drawPedal(canvas, brakePedal, "BRAKE", AetherTheme.DANGER, brakeValue);
        drawPedal(canvas, throttlePedal, "GAS", AetherTheme.SUCCESS, throttleValue);
        drawPaddleButton(canvas, gearUp, "+ GEAR", AetherTheme.PRIMARY);
        drawPaddleButton(canvas, gearDown, "- GEAR", AetherTheme.ON_SURFACE);
        drawPaddleButton(canvas, handbrake, "HANDBRAKE", AetherTheme.WARNING);

        // Look-around swipe zone
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x6612161E);
        canvas.drawRoundRect(lookZone, lookZone.height() * 0.35f, lookZone.height() * 0.35f, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, getWidth() * 0.002f));
        paint.setColor(0x33FFFFFF);
        canvas.drawRoundRect(lookZone, lookZone.height() * 0.35f, lookZone.height() * 0.35f, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(lookZone.height() * 0.30f);
        textPaint.setColor(AetherTheme.ON_SURFACE_VARIANT);
        canvas.drawText("LOOK-AROUND SWIPE", lookZone.centerX(),
                lookZone.centerY() - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);
    }

    private void drawWheel(Canvas canvas) {
        float rotation = steering * 140f;

        int save = canvas.save();
        canvas.rotate(rotation, wheelX, wheelY);

        // Rim
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(wheelRim);
        paint.setShader(new LinearGradient(wheelX - wheelRadius, wheelY - wheelRadius,
                wheelX + wheelRadius, wheelY + wheelRadius,
                0xFF2A303C, 0xFF0E1116, Shader.TileMode.CLAMP));
        canvas.drawCircle(wheelX, wheelY, wheelRadius - wheelRim / 2f, paint);
        paint.setShader(null);

        paint.setStrokeWidth(wheelRim * 0.16f);
        paint.setColor(0x33FFFFFF);
        canvas.drawCircle(wheelX, wheelY, wheelRadius - wheelRim / 2f, paint);

        // Top marker
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(skinAccent);
        RectF marker = new RectF(wheelX - wheelRim * 0.16f, wheelY - wheelRadius - wheelRim * 0.55f,
                wheelX + wheelRim * 0.16f, wheelY - wheelRadius + wheelRim * 0.10f);
        canvas.drawRoundRect(marker, wheelRim * 0.16f, wheelRim * 0.16f, paint);

        // Spokes
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(wheelRim * 0.42f);
        paint.setColor(0xFF191D24);
        canvas.drawLine(wheelX, wheelY, wheelX - wheelRadius * 0.78f, wheelY, paint);
        canvas.drawLine(wheelX, wheelY, wheelX + wheelRadius * 0.78f, wheelY, paint);

        canvas.restoreToCount(save);

        // Hub + horn
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(wheelX - wheelRim * 0.3f, wheelY - wheelRim * 0.3f,
                wheelRim * 2.2f, 0xFF2C323D, 0xFF12151B, Shader.TileMode.CLAMP));
        canvas.drawCircle(wheelX, wheelY, wheelRim * 1.25f, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, wheelRim * 0.10f));
        paint.setColor(hornPressed ? AetherTheme.alpha(skinAccent, 0.9f) : 0x44FFFFFF);
        canvas.drawCircle(wheelX, wheelY, wheelRim * 1.25f, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(wheelRim * 0.55f);
        textPaint.setColor(hornPressed ? skinAccent : AetherTheme.ON_SURFACE);
        canvas.drawText("HORN", wheelX,
                wheelY - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);

        // Degree readout
        textPaint.setTypeface(AetherTheme.mono());
        textPaint.setTextSize(wheelRadius * 0.16f);
        textPaint.setColor(AetherTheme.PRIMARY);
        canvas.drawText(Math.round(rotation) + "\u00B0", wheelX,
                wheelY + wheelRadius * 1.35f, textPaint);
    }

    private void drawPedal(Canvas canvas, RectF bounds, String label, int color, float travel) {
        float radius = bounds.width() * 0.18f;

        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(bounds.left, bounds.top, bounds.left, bounds.bottom,
                0xFF0C0F16, 0xFF181E2A, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(bounds, radius, radius, paint);
        paint.setShader(null);

        // Travel fill grows from the bottom
        float fillHeight = bounds.height() * Math.max(0.06f, travel);
        RectF fill = new RectF(bounds.left + 2f, bounds.bottom - fillHeight,
                bounds.right - 2f, bounds.bottom - 2f);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(AetherTheme.alpha(color, 0.45f));
        canvas.drawRoundRect(fill, radius, radius, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, bounds.width() * 0.05f));
        paint.setColor(AetherTheme.alpha(color, 0.85f));
        canvas.drawRoundRect(bounds, radius, radius, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(bounds.width() * 0.20f);
        textPaint.setColor(AetherTheme.ON_SURFACE);
        canvas.drawText(label, bounds.centerX(), bounds.top + bounds.height() * 0.14f, textPaint);

        textPaint.setTypeface(AetherTheme.mono());
        textPaint.setColor(color);
        canvas.drawText(Math.round(travel * 100) + "%", bounds.centerX(),
                bounds.top + bounds.height() * 0.26f, textPaint);
    }

    private void drawPaddleButton(Canvas canvas, RectF bounds, String label, int color) {
        float radius = bounds.height() * 0.35f;
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(bounds.left, bounds.top, bounds.left, bounds.bottom,
                0xFF2D3442, 0xFF151922, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(bounds, radius, radius, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, bounds.height() * 0.06f));
        paint.setColor(AetherTheme.alpha(color, 0.6f));
        canvas.drawRoundRect(bounds, radius, radius, paint);

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextSize(bounds.height() * 0.34f);
        textPaint.setColor(color);
        canvas.drawText(label, bounds.centerX(),
                bounds.centerY() - (textPaint.descent() + textPaint.ascent()) / 2f, textPaint);
    }

    // ---------------------------------------------------------------- touch handling

    private int hitTest(float x, float y) {
        float scaledX = (x - getWidth() / 2f) / scale + getWidth() / 2f;
        float scaledY = (y - getHeight()) / scale + getHeight();
        x = scaledX;
        y = scaledY;

        if (mode == MODE_DRIVING) {
            if (distance(x, y, wheelX, wheelY) <= wheelRadius + wheelRim * 0.6f) {
                return distance(x, y, wheelX, wheelY) <= wheelRim * 1.4f ? CONTROL_HORN : CONTROL_WHEEL;
            }
            if (brakePedal.contains(x, y)) {
                return CONTROL_BRAKE;
            }
            if (throttlePedal.contains(x, y)) {
                return CONTROL_THROTTLE;
            }
            if (gearUp.contains(x, y)) {
                return CONTROL_GEAR_UP;
            }
            if (gearDown.contains(x, y)) {
                return CONTROL_GEAR_DOWN;
            }
            if (handbrake.contains(x, y)) {
                return CONTROL_HANDBRAKE;
            }
            if (lookZone.contains(x, y)) {
                return CONTROL_LOOK;
            }
            return CONTROL_NONE;
        }

        if (distance(x, y, leftStickX, leftStickY) <= leftStickRadius * 1.25f) {
            return CONTROL_LSTICK;
        }
        if (distance(x, y, rightStickX, rightStickY) <= rightStickRadius * 1.25f) {
            return CONTROL_RSTICK;
        }
        if (distance(x, y, dpadX, dpadY) <= dpadRadius * 1.15f) {
            return CONTROL_DPAD;
        }
        if (distance(x, y, abxyX, abxyY - abxySpacing) <= buttonRadius * 1.3f) {
            return CONTROL_Y;
        }
        if (distance(x, y, abxyX - abxySpacing, abxyY) <= buttonRadius * 1.3f) {
            return CONTROL_X;
        }
        if (distance(x, y, abxyX + abxySpacing, abxyY) <= buttonRadius * 1.3f) {
            return CONTROL_B;
        }
        if (distance(x, y, abxyX, abxyY + abxySpacing) <= buttonRadius * 1.3f) {
            return CONTROL_A;
        }
        if (leftTrigger.contains(x, y)) {
            return CONTROL_LT;
        }
        if (leftBumper.contains(x, y)) {
            return CONTROL_LB;
        }
        if (rightTrigger.contains(x, y)) {
            return CONTROL_RT;
        }
        if (rightBumper.contains(x, y)) {
            return CONTROL_RB;
        }
        if (viewPod.contains(x, y)) {
            return CONTROL_VIEW;
        }
        if (guidePod.contains(x, y)) {
            return CONTROL_GUIDE;
        }
        if (menuPod.contains(x, y)) {
            return CONTROL_MENU;
        }
        return CONTROL_NONE;
    }

    private float distance(float x1, float y1, float x2, float y2) {
        return (float) Math.hypot(x1 - x2, y1 - y2);
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        int index = event.getActionIndex();
        int pointerId = event.getPointerId(index);

        switch (action) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN: {
                float x = toContentX(event.getX(index));
                float y = toContentY(event.getY(index));
                int control = hitTest(event.getX(index), event.getY(index));
                if (control == CONTROL_NONE) {
                    return false;
                }
                Pointer pointer = new Pointer();
                pointer.control = control;
                pointer.lastX = x;
                pointer.lastY = y;
                pointers.put(pointerId, pointer);
                pressControl(control, x, y, pointer);
                AetherTheme.haptic(this, hapticsEnabled);
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                for (int i = 0; i < event.getPointerCount(); i++) {
                    Pointer pointer = pointers.get(event.getPointerId(i));
                    if (pointer == null) {
                        continue;
                    }
                    float x = toContentX(event.getX(i));
                    float y = toContentY(event.getY(i));
                    moveControl(pointer, x, y);
                    pointer.lastX = x;
                    pointer.lastY = y;
                }
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_UP:
            case MotionEvent.ACTION_CANCEL: {
                Pointer pointer = pointers.get(pointerId);
                if (pointer != null) {
                    releaseControl(pointer);
                    pointers.remove(pointerId);
                }
                invalidate();
                return true;
            }
        }
        return false;
    }

    private float toContentX(float x) {
        return (x - getWidth() / 2f) / scale + getWidth() / 2f;
    }

    private float toContentY(float y) {
        return (y - getHeight()) / scale + getHeight();
    }

    private void pressControl(int control, float x, float y, Pointer pointer) {
        switch (control) {
            case CONTROL_LSTICK:
                updateLeftStick(x, y);
                break;
            case CONTROL_RSTICK:
                updateRightStick(x, y);
                break;
            case CONTROL_DPAD:
                updateDpad(x, y);
                break;
            case CONTROL_A:
                controller.setAPressed(true);
                break;
            case CONTROL_B:
                controller.setBPressed(true);
                break;
            case CONTROL_X:
                controller.setXPressed(true);
                break;
            case CONTROL_Y:
                controller.setYPressed(true);
                break;
            case CONTROL_LB:
                controller.setLBPressed(true);
                break;
            case CONTROL_RB:
                controller.setRBPressed(true);
                break;
            case CONTROL_LT:
                setTrigger(true, 255);
                break;
            case CONTROL_RT:
                setTrigger(false, 255);
                break;
            case CONTROL_VIEW:
                controller.setBackPressed(true);
                break;
            case CONTROL_GUIDE:
                controller.setGuidePressed(true);
                break;
            case CONTROL_MENU:
                controller.setStartPressed(true);
                break;
            case CONTROL_WHEEL:
                updateSteering(x, y);
                break;
            case CONTROL_HORN:
                hornPressed = true;
                controller.setAPressed(true);
                break;
            case CONTROL_BRAKE:
                updatePedal(x, y, true);
                break;
            case CONTROL_THROTTLE:
                updatePedal(x, y, false);
                break;
            case CONTROL_GEAR_UP:
                controller.setUpPressed(true);
                break;
            case CONTROL_GEAR_DOWN:
                controller.setDownPressed(true);
                break;
            case CONTROL_HANDBRAKE:
                controller.setBPressed(true);
                break;
            case CONTROL_LOOK:
                break;
            default:
                break;
        }
    }

    private void moveControl(Pointer pointer, float x, float y) {
        switch (pointer.control) {
            case CONTROL_LSTICK:
                updateLeftStick(x, y);
                break;
            case CONTROL_RSTICK:
                updateRightStick(x, y);
                break;
            case CONTROL_DPAD:
                updateDpad(x, y);
                break;
            case CONTROL_WHEEL:
                updateSteering(x, y);
                break;
            case CONTROL_BRAKE:
                updatePedal(x, y, true);
                break;
            case CONTROL_THROTTLE:
                updatePedal(x, y, false);
                break;
            case CONTROL_LOOK:
                applyLookDelta(x - pointer.lastX, y - pointer.lastY);
                break;
            default:
                break;
        }
    }

    private void releaseControl(Pointer pointer) {
        switch (pointer.control) {
            case CONTROL_LSTICK:
                leftStickDx = 0f;
                leftStickDy = 0f;
                controller.getControllerInputContext().leftStickX = 0;
                controller.getControllerInputContext().leftStickY = 0;
                controller.sendControllerInputContext();
                break;
            case CONTROL_RSTICK:
                rightStickDx = 0f;
                rightStickDy = 0f;
                controller.getControllerInputContext().rightStickX = 0;
                controller.getControllerInputContext().rightStickY = 0;
                controller.sendControllerInputContext();
                break;
            case CONTROL_DPAD:
                controller.setUpPressed(false);
                controller.setDownPressed(false);
                controller.setLeftPressed(false);
                controller.setRightPressed(false);
                break;
            case CONTROL_A:
                controller.setAPressed(false);
                break;
            case CONTROL_B:
                controller.setBPressed(false);
                break;
            case CONTROL_X:
                controller.setXPressed(false);
                break;
            case CONTROL_Y:
                controller.setYPressed(false);
                break;
            case CONTROL_LB:
                controller.setLBPressed(false);
                break;
            case CONTROL_RB:
                controller.setRBPressed(false);
                break;
            case CONTROL_LT:
                setTrigger(true, 0);
                break;
            case CONTROL_RT:
                setTrigger(false, 0);
                break;
            case CONTROL_VIEW:
                controller.setBackPressed(false);
                break;
            case CONTROL_GUIDE:
                controller.setGuidePressed(false);
                break;
            case CONTROL_MENU:
                controller.setStartPressed(false);
                break;
            case CONTROL_HORN:
                hornPressed = false;
                controller.setAPressed(false);
                break;
            case CONTROL_BRAKE:
                brakeValue = 0f;
                setTrigger(true, 0);
                break;
            case CONTROL_THROTTLE:
                throttleValue = 0f;
                setTrigger(false, 0);
                break;
            case CONTROL_GEAR_UP:
                controller.setUpPressed(false);
                break;
            case CONTROL_GEAR_DOWN:
                controller.setDownPressed(false);
                break;
            case CONTROL_HANDBRAKE:
                controller.setBPressed(false);
                break;
            case CONTROL_LOOK:
                controller.getControllerInputContext().rightStickX = 0;
                controller.getControllerInputContext().rightStickY = 0;
                controller.sendControllerInputContext();
                break;
            default:
                break;
        }
    }

    private void updateLeftStick(float x, float y) {
        float dx = x - leftStickX;
        float dy = y - leftStickY;
        float distance = (float) Math.hypot(dx, dy);
        float max = leftStickRadius;
        if (distance > max) {
            dx = dx / distance * max;
            dy = dy / distance * max;
            distance = max;
        }
        leftStickDx = dx / max;
        leftStickDy = dy / max;
        controller.getControllerInputContext().leftStickX = (short) (leftStickDx * 32767);
        controller.getControllerInputContext().leftStickY = (short) (-(leftStickDy * 32767));
        controller.sendControllerInputContext();
    }

    private void updateRightStick(float x, float y) {
        float dx = x - rightStickX;
        float dy = y - rightStickY;
        float distance = (float) Math.hypot(dx, dy);
        float max = rightStickRadius;
        if (distance > max) {
            dx = dx / distance * max;
            dy = dy / distance * max;
        }
        rightStickDx = dx / max;
        rightStickDy = dy / max;
        controller.getControllerInputContext().rightStickX = (short) (rightStickDx * 32767);
        controller.getControllerInputContext().rightStickY = (short) (-(rightStickDy * 32767));
        controller.sendControllerInputContext();
    }

    private void updateDpad(float x, float y) {
        float dx = x - dpadX;
        float dy = y - dpadY;
        if (Math.hypot(dx, dy) < dpadRadius * 0.25f) {
            controller.setUpPressed(false);
            controller.setDownPressed(false);
            controller.setLeftPressed(false);
            controller.setRightPressed(false);
            return;
        }
        boolean horizontal = Math.abs(dx) > Math.abs(dy);
        controller.setUpPressed(!horizontal && dy < 0);
        controller.setDownPressed(!horizontal && dy > 0);
        controller.setLeftPressed(horizontal && dx < 0);
        controller.setRightPressed(horizontal && dx > 0);
    }

    private void updateSteering(float x, float y) {
        float dx = x - wheelX;
        float dy = y - wheelY;
        float angle = (float) Math.toDegrees(Math.atan2(dy, dx)) + 90f;
        if (angle > 180f) {
            angle -= 360f;
        }
        steering = Math.max(-1f, Math.min(1f, angle / 70f));
        controller.getControllerInputContext().leftStickX = (short) (steering * 32767);
        controller.getControllerInputContext().leftStickY = 0;
        controller.sendControllerInputContext();
    }

    private void updatePedal(float x, float y, boolean brake) {
        RectF bounds = brake ? brakePedal : throttlePedal;
        float value = (bounds.bottom - y) / bounds.height();
        value = Math.max(0f, Math.min(1f, value));
        if (brake) {
            brakeValue = value;
            setTrigger(true, Math.round(value * 255));
        } else {
            throttleValue = value;
            setTrigger(false, Math.round(value * 255));
        }
    }

    private void applyLookDelta(float dx, float dy) {
        float gain = 900f;
        controller.getControllerInputContext().rightStickX =
                (short) Math.max(-32767, Math.min(32767, dx * gain));
        controller.getControllerInputContext().rightStickY =
                (short) Math.max(-32767, Math.min(32767, -dy * gain));
        controller.sendControllerInputContext();
    }

    private void setTrigger(boolean left, int value) {
        if (left) {
            controller.getControllerInputContext().leftTrigger = (byte) value;
        } else {
            controller.getControllerInputContext().rightTrigger = (byte) value;
        }
        controller.sendControllerInputContext();
    }

    /** Releases everything - used when the overlay is hidden or the layout switches. */
    public void releaseAll() {
        for (int i = 0; i < pointers.size(); i++) {
            releaseControl(pointers.valueAt(i));
        }
        pointers.clear();
        leftStickDx = 0f;
        leftStickDy = 0f;
        rightStickDx = 0f;
        rightStickDy = 0f;
        steering = 0f;
        throttleValue = 0f;
        brakeValue = 0f;
        hornPressed = false;
        invalidate();
    }
}
