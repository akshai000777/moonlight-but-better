package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Color;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.EnumMap;
import java.util.Map;

/**
 * Bottom-left thumb-arc mode dock: Control / Keyboard / 3D Pad.
 * Glass pods with an active cyan state, matching the AetherStream control overlay.
 */
public class AetherDock extends LinearLayout {
    public enum Mode {
        CONTROL,
        KEYBOARD,
        CONTROLLER_3D
    }

    public interface Listener {
        void onModeSelected(Mode mode);
    }

    private final Map<Mode, TextView> pods = new EnumMap<>(Mode.class);
    private final Map<Mode, GlassPodDrawable> backgrounds = new EnumMap<>(Mode.class);
    private final Listener listener;
    private Mode activeMode = Mode.CONTROL;

    public AetherDock(Context context, Listener listener) {
        super(context);
        this.listener = listener;

        setOrientation(HORIZONTAL);
        setGravity(Gravity.CENTER_VERTICAL);
        float radius = AetherTheme.dp(context, AetherTheme.RADIUS_XL);
        setBackground(new GlassPodDrawable(radius));
        setPadding(
                Math.round(AetherTheme.dp(context, 6)),
                Math.round(AetherTheme.dp(context, 6)),
                Math.round(AetherTheme.dp(context, 6)),
                Math.round(AetherTheme.dp(context, 6)));

        addPod(Mode.CONTROL, "CONTROL");
        addPod(Mode.KEYBOARD, "KEYBOARD");
        addPod(Mode.CONTROLLER_3D, "3D PAD");

        updatePodStates();
    }

    private void addPod(Mode mode, String label) {
        Context context = getContext();

        GlassPodDrawable background = new GlassPodDrawable(AetherTheme.dp(context, AetherTheme.RADIUS_MD));
        backgrounds.put(mode, background);

        TextView pod = new TextView(context);
        pod.setText(label);
        pod.setTypeface(AetherTheme.display());
        pod.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        pod.setLetterSpacing(0.08f);
        pod.setGravity(Gravity.CENTER);
        pod.setTextColor(AetherTheme.ON_SURFACE_VARIANT);
        pod.setBackground(background);
        pod.setFocusable(false);
        pod.setClickable(true);
        pod.setMinHeight(Math.round(AetherTheme.dp(context, AetherTheme.TOUCH_MIN_DP)));
        pod.setMinWidth(Math.round(AetherTheme.dp(context, AetherTheme.TOUCH_MIN_DP)));
        pod.setPadding(
                Math.round(AetherTheme.dp(context, 16)),
                Math.round(AetherTheme.dp(context, 12)),
                Math.round(AetherTheme.dp(context, 16)),
                Math.round(AetherTheme.dp(context, 12)));

        LayoutParams params = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
        params.setMargins(Math.round(AetherTheme.dp(context, 2)), 0,
                Math.round(AetherTheme.dp(context, 2)), 0);

        pod.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v, AetherSettings.isHapticsEnabled(getContext()));
                setActiveMode(mode);
                if (listener != null) {
                    listener.onModeSelected(mode);
                }
            }
        });

        pods.put(mode, pod);
        addView(pod, params);
    }

    public void setActiveMode(Mode mode) {
        activeMode = mode;
        updatePodStates();
    }

    public Mode getActiveMode() {
        return activeMode;
    }

    public void setPodAvailable(Mode mode, boolean available) {
        TextView pod = pods.get(mode);
        if (pod != null) {
            pod.setVisibility(available ? VISIBLE : GONE);
        }
    }

    private void updatePodStates() {
        for (Map.Entry<Mode, TextView> entry : pods.entrySet()) {
            boolean active = entry.getKey() == activeMode;
            TextView pod = entry.getValue();
            GlassPodDrawable background = backgrounds.get(entry.getKey());
            if (background != null) {
                background.setActive(active);
            }
            pod.setTextColor(active ? AetherTheme.PRIMARY : AetherTheme.ON_SURFACE_VARIANT);
        }
        invalidate();
    }

    /** Keeps the dock legible over bright gameplay video. */
    public void applyScrim(boolean scrim) {
        setAlpha(scrim ? 1f : 0.9f);
        setBackgroundColor(Color.TRANSPARENT);
    }
}
