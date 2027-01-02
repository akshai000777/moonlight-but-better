package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

/**
 * 3D Controller Mode overlay: the interactive pad plus a floating switcher
 * (Full Controller / Driving) with a controller tuning sheet (skin, size).
 */
public class Controller3DOverlay extends FrameLayout {
    public interface Listener {
        void onClosed();
    }

    private final Controller3DPadView padView;
    private final Listener listener;

    private TextView fullTab;
    private TextView drivingTab;
    private TextView[] skinPods;
    private TextView scaleReadout;
    private LinearLayout settingsSheet;

    public Controller3DOverlay(Context context, VirtualController controller, Listener listener) {
        super(context);
        this.listener = listener;

        setFocusable(false);
        setClickable(false);

        padView = new Controller3DPadView(context, controller);
        padView.setMode(AetherSettings.isDrivingModeDefault(context)
                ? Controller3DPadView.MODE_DRIVING : Controller3DPadView.MODE_FULL);
        addView(padView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        addView(buildHeader(context), topParams(context));
        addView(buildSettingsSheet(context), sheetParams(context));
        updateTabs(padView.getMode());
    }

    private FrameLayout.LayoutParams topParams(Context context) {
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.gravity = Gravity.TOP | Gravity.END;
        params.setMargins(0, Math.round(AetherTheme.dp(context, 16)),
                Math.round(AetherTheme.dp(context, 24)), 0);
        return params;
    }

    private FrameLayout.LayoutParams sheetParams(Context context) {
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                Math.round(AetherTheme.dp(context, 260)), ViewGroup.LayoutParams.WRAP_CONTENT);
        params.gravity = Gravity.TOP | Gravity.END;
        params.setMargins(0, Math.round(AetherTheme.dp(context, 76)),
                Math.round(AetherTheme.dp(context, 24)), 0);
        return params;
    }

    private LinearLayout buildHeader(Context context) {
        LinearLayout header = new LinearLayout(context);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        float radius = AetherTheme.dp(context, AetherTheme.RADIUS_XL);
        header.setBackground(new GlassPodDrawable(radius));
        int padding = Math.round(AetherTheme.dp(context, 6));
        header.setPadding(padding, padding, padding, padding);

        fullTab = AetherPods.create(context, "FULL PAD", true);
        drivingTab = AetherPods.create(context, "DRIVING", false);
        fullTab.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                switchMode(Controller3DPadView.MODE_FULL);
            }
        });
        drivingTab.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                switchMode(Controller3DPadView.MODE_DRIVING);
            }
        });

        TextView tuning = AetherPods.create(context, "TUNE", false);
        tuning.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                settingsSheet.setVisibility(settingsSheet.getVisibility() == VISIBLE ? GONE : VISIBLE);
            }
        });

        TextView close = AetherPods.create(context, "CLOSE", false);
        close.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                if (listener != null) {
                    listener.onClosed();
                }
            }
        });

        header.addView(fullTab, AetherPods.params(context, 2));
        header.addView(drivingTab, AetherPods.params(context, 2));
        header.addView(tuning, AetherPods.params(context, 2));
        header.addView(close, AetherPods.params(context, 2));
        return header;
    }

    private LinearLayout buildSettingsSheet(Context context) {
        LinearLayout sheet = new LinearLayout(context);
        sheet.setOrientation(LinearLayout.VERTICAL);
        float radius = AetherTheme.dp(context, AetherTheme.RADIUS_LG);
        sheet.setBackground(new GlassPodDrawable(radius));
        int padding = Math.round(AetherTheme.dp(context, 16));
        sheet.setPadding(padding, padding, padding, padding);
        sheet.setVisibility(GONE);

        TextView title = new TextView(context);
        title.setText("CONTROLLER TUNING");
        title.setTypeface(AetherTheme.display());
        title.setTextSize(11f);
        title.setLetterSpacing(0.08f);
        title.setTextColor(AetherTheme.PRIMARY);
        sheet.addView(title);

        TextView skinLabel = label(context, "CONTROLLER SKIN");
        sheet.addView(skinLabel);

        LinearLayout skins = new LinearLayout(context);
        skins.setOrientation(LinearLayout.HORIZONTAL);
        String currentSkin = AetherSettings.controllerSkin(context);
        TextView carbon = AetherPods.create(context, "CARBON", AetherSettings.SKIN_CARBON.equals(currentSkin));
        TextView midnight = AetherPods.create(context, "MIDNIGHT", AetherSettings.SKIN_MIDNIGHT.equals(currentSkin));
        TextView white = AetherPods.create(context, "WHITE", AetherSettings.SKIN_WHITE.equals(currentSkin));
        TextView glass = AetherPods.create(context, "GLASS", AetherSettings.SKIN_GLASS.equals(currentSkin));
        skinPods = new TextView[]{carbon, midnight, white, glass};

        OnClickListener skinClick = new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                String skin;
                if (v == midnight) {
                    skin = AetherSettings.SKIN_MIDNIGHT;
                } else if (v == white) {
                    skin = AetherSettings.SKIN_WHITE;
                } else if (v == glass) {
                    skin = AetherSettings.SKIN_GLASS;
                } else {
                    skin = AetherSettings.SKIN_CARBON;
                }
                padView.applySkin(skin);
                AetherPods.select(skinPods, (TextView) v);
            }
        };
        carbon.setOnClickListener(skinClick);
        midnight.setOnClickListener(skinClick);
        white.setOnClickListener(skinClick);
        glass.setOnClickListener(skinClick);

        skins.addView(carbon, AetherPods.params(context, 2));
        skins.addView(midnight, AetherPods.params(context, 2));
        skins.addView(white, AetherPods.params(context, 2));
        skins.addView(glass, AetherPods.params(context, 2));
        sheet.addView(skins);

        sheet.addView(label(context, "SIZE SCALE"));
        scaleReadout = new TextView(context);
        scaleReadout.setTypeface(AetherTheme.mono());
        scaleReadout.setTextSize(12f);
        scaleReadout.setTextColor(AetherTheme.PRIMARY);
        scaleReadout.setText(AetherSettings.controllerScale(context) + "%");
        sheet.addView(scaleReadout);

        SeekBar scaleBar = new SeekBar(context);
        scaleBar.setMax(40);
        scaleBar.setProgress(Math.max(0, AetherSettings.controllerScale(context) - 75));
        scaleBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                int percent = 75 + progress;
                scaleReadout.setText(percent + "%");
                padView.setScalePercent(percent);
            }

            @Override
            public void onStartTrackingTouch(SeekBar seekBar) {
            }

            @Override
            public void onStopTrackingTouch(SeekBar seekBar) {
            }
        });
        sheet.addView(scaleBar);
        return sheet;
    }

    private TextView label(Context context, String text) {
        TextView label = new TextView(context);
        label.setText(text);
        label.setTypeface(AetherTheme.display());
        label.setTextSize(10f);
        label.setLetterSpacing(0.08f);
        label.setTextColor(AetherTheme.ON_SURFACE_VARIANT);
        label.setPadding(0, Math.round(AetherTheme.dp(context, 10)), 0,
                Math.round(AetherTheme.dp(context, 4)));
        return label;
    }

    /** Animates the 240ms morph between the full controller and the driving rig. */
    private void switchMode(int mode) {
        padView.animate().alpha(0f).scaleX(0.97f).scaleY(0.97f)
                .setDuration(AetherTheme.PRESS_MS)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        padView.setMode(mode);
                        updateTabs(mode);
                        padView.animate().alpha(1f).scaleX(1f).scaleY(1f)
                                .setDuration(AetherTheme.PANEL_MS).start();
                    }
                }).start();
    }

    private void updateTabs(int mode) {
        boolean full = mode == Controller3DPadView.MODE_FULL;
        AetherPods.setActive(fullTab, full);
        AetherPods.setActive(drivingTab, !full);
    }

    public void animateIn() {
        setAlpha(0f);
        animate().alpha(1f).setDuration(AetherTheme.PANEL_MS).start();
    }

    public void releaseAll() {
        padView.releaseAll();
    }
}
