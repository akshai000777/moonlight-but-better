package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Factory for the small glass pods (segmented controls, chips, tabs) used across the overlay. */
public final class AetherPods {
    private AetherPods() {
    }

    public static TextView create(Context context, String label, boolean active) {
        TextView pod = new TextView(context);
        pod.setText(label);
        pod.setTypeface(AetherTheme.display());
        pod.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        pod.setLetterSpacing(0.08f);
        pod.setGravity(Gravity.CENTER);
        pod.setTextColor(active ? AetherTheme.PRIMARY : AetherTheme.ON_SURFACE_VARIANT);
        pod.setBackground(new GlassPodDrawable(AetherTheme.dp(context, AetherTheme.RADIUS_SM)));
        pod.setFocusable(false);
        pod.setClickable(true);
        pod.setMinHeight(Math.round(AetherTheme.dp(context, 40)));
        pod.setMinWidth(Math.round(AetherTheme.dp(context, 40)));
        pod.setPadding(
                Math.round(AetherTheme.dp(context, 12)),
                Math.round(AetherTheme.dp(context, 8)),
                Math.round(AetherTheme.dp(context, 12)),
                Math.round(AetherTheme.dp(context, 8)));
        setActive(pod, active);
        return pod;
    }

    public static void setActive(TextView pod, boolean active) {
        if (pod == null) {
            return;
        }
        Drawable background = pod.getBackground();
        if (background instanceof GlassPodDrawable) {
            ((GlassPodDrawable) background).setActive(active);
        }
        pod.setTextColor(active ? AetherTheme.PRIMARY : AetherTheme.ON_SURFACE_VARIANT);
        pod.invalidate();
    }

    public static LinearLayout.LayoutParams params(Context context, int horizontalMarginDp) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        int margin = Math.round(AetherTheme.dp(context, horizontalMarginDp));
        params.setMargins(margin, 0, margin, 0);
        return params;
    }

    /** Makes every pod in {@code group} inactive except {@code active}, and highlights it. */
    public static void select(TextView[] group, TextView active) {
        for (TextView pod : group) {
            setActive(pod, pod == active);
        }
    }

    public static void setEnabledState(View pod, boolean enabled) {
        pod.setEnabled(enabled);
        pod.setAlpha(enabled ? 1f : 0.4f);
    }
}
