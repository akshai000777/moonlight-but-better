package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Keyboard Mode overlay: a floating, skeuomorphic hardware keyboard deck with layout tabs,
 * deck-size and finish switchers, plus a tap-out scrim.
 */
public class AetherKeyboardOverlay extends FrameLayout {
    public interface Listener {
        void onClosed();
    }

    private final VirtualController controller;
    private final KeyboardDeckView deck;
    private final FrameLayout deckHolder;
    private final LinearLayout topBar;
    private final Listener listener;

    private TextView fullTab;
    private TextView gameTab;
    private TextView size60;
    private TextView size75;
    private TextView sizeFull;
    private TextView[] themePods;

    public AetherKeyboardOverlay(Context context, VirtualController controller, Listener listener) {
        super(context);
        this.controller = controller;
        this.listener = listener;

        setClickable(true);
        setFocusable(false);
        setBackgroundColor(AetherTheme.alpha(AetherTheme.SCRIM, 0.55f));
        setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                close();
            }
        });

        deckHolder = new FrameLayout(context);
        deckHolder.setClickable(true);

        deck = new KeyboardDeckView(context, controller);
        deckHolder.addView(deck, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        topBar = buildTopBar(context);

        FrameLayout.LayoutParams holderParams = new FrameLayout.LayoutParams(
                Math.round(AetherTheme.dp(context, 640)), Math.round(AetherTheme.dp(context, 250)));
        holderParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        holderParams.setMargins(0, 0, 0, Math.round(AetherTheme.dp(context, 20)));
        addView(deckHolder, holderParams);

        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        barParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        barParams.setMargins(0, 0, 0, Math.round(AetherTheme.dp(context, 260)));
        addView(topBar, barParams);
    }

    private LinearLayout buildTopBar(Context context) {
        LinearLayout bar = new LinearLayout(context);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);

        fullTab = AetherPods.create(context, "FULL KB", true);
        gameTab = AetherPods.create(context, "GAME KEYS", false);
        fullTab.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                deck.setDeckMode(KeyboardDeckView.DECK_FULL);
                AetherPods.select(new TextView[]{fullTab, gameTab}, fullTab);
            }
        });
        gameTab.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                deck.setDeckMode(KeyboardDeckView.DECK_GAME);
                AetherPods.select(new TextView[]{fullTab, gameTab}, gameTab);
            }
        });

        size60 = AetherPods.create(context, "60%", false);
        size75 = AetherPods.create(context, "75%", AetherSettings.keyboardDeckFraction(context) < 0.8f
                && AetherSettings.keyboardDeckFraction(context) > 0.6f);
        sizeFull = AetherPods.create(context, "FULL", AetherSettings.keyboardDeckFraction(context) >= 0.99f);
        size60.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                applySizePods(0.6f);
            }
        });
        size75.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                applySizePods(0.75f);
            }
        });
        sizeFull.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                applySizePods(1f);
            }
        });

        String theme = AetherSettings.keyboardTheme(context);
        TextView graphite = AetherPods.create(context, "GRAPHITE", AetherSettings.THEME_GRAPHITE.equals(theme));
        TextView cream = AetherPods.create(context, "CREAM", AetherSettings.THEME_CREAM.equals(theme));
        TextView aluminium = AetherPods.create(context, "ALU", AetherSettings.THEME_ALUMINIUM.equals(theme));
        TextView midnight = AetherPods.create(context, "MIDNIGHT", AetherSettings.THEME_MIDNIGHT.equals(theme));
        themePods = new TextView[]{graphite, cream, aluminium, midnight};

        View.OnClickListener themeClick = new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                String value;
                if (v == cream) {
                    value = AetherSettings.THEME_CREAM;
                } else if (v == aluminium) {
                    value = AetherSettings.THEME_ALUMINIUM;
                } else if (v == midnight) {
                    value = AetherSettings.THEME_MIDNIGHT;
                } else {
                    value = AetherSettings.THEME_GRAPHITE;
                }
                deck.applyTheme(value);
                AetherPods.select(themePods, (TextView) v);
            }
        };
        graphite.setOnClickListener(themeClick);
        cream.setOnClickListener(themeClick);
        aluminium.setOnClickListener(themeClick);
        midnight.setOnClickListener(themeClick);

        TextView close = AetherPods.create(context, "CLOSE", false);
        close.setOnClickListener(new OnClickListener() {
            @Override
            public void onClick(View v) {
                AetherTheme.haptic(v);
                close();
            }
        });

        bar.addView(fullTab, AetherPods.params(context, 2));
        bar.addView(gameTab, AetherPods.params(context, 2));
        bar.addView(spacer(context, 12));
        bar.addView(size60, AetherPods.params(context, 2));
        bar.addView(size75, AetherPods.params(context, 2));
        bar.addView(sizeFull, AetherPods.params(context, 2));
        bar.addView(spacer(context, 12));
        bar.addView(graphite, AetherPods.params(context, 2));
        bar.addView(cream, AetherPods.params(context, 2));
        bar.addView(aluminium, AetherPods.params(context, 2));
        bar.addView(midnight, AetherPods.params(context, 2));
        bar.addView(spacer(context, 12));
        bar.addView(close, AetherPods.params(context, 2));
        return bar;
    }

    private View spacer(Context context, int widthDp) {
        View view = new View(context);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                Math.round(AetherTheme.dp(context, widthDp)), 1);
        view.setLayoutParams(params);
        return view;
    }

    private void applySizePods(float fraction) {
        ViewGroup.LayoutParams params = deckHolder.getLayoutParams();
        params.width = Math.round(getWidth() * fraction);
        deckHolder.setLayoutParams(params);
        deck.requestLayout();
        AetherPods.select(new TextView[]{size60, size75, sizeFull},
                fraction >= 0.99f ? sizeFull : (fraction <= 0.6f ? size60 : size75));
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        float fraction = AetherSettings.keyboardDeckFraction(getContext());
        ViewGroup.LayoutParams holderParams = deckHolder.getLayoutParams();
        holderParams.width = Math.round(w * fraction);
        holderParams.height = Math.round(Math.max(AetherTheme.dp(getContext(), 170),
                Math.min(AetherTheme.dp(getContext(), 300), w * fraction * 0.42f)));
        deckHolder.setLayoutParams(holderParams);

        ViewGroup.LayoutParams barParams = topBar.getLayoutParams();
        if (barParams instanceof FrameLayout.LayoutParams) {
            ((FrameLayout.LayoutParams) barParams).bottomMargin =
                    holderParams.height + Math.round(AetherTheme.dp(getContext(), 28));
            topBar.setLayoutParams(barParams);
        }
    }

    /** Slide-and-fade entrance so the deck feels like hardware arriving on screen. */
    public void animateIn() {
        setAlpha(0f);
        deckHolder.setTranslationY(AetherTheme.dp(getContext(), 60));
        animate().alpha(1f).setDuration(AetherTheme.PANEL_MS).start();
        deckHolder.animate().translationY(0f).setDuration(AetherTheme.PANEL_MS).start();
    }

    public void close() {
        deck.releaseAll();
        if (listener != null) {
            listener.onClosed();
        }
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        return super.onTouchEvent(event);
    }
}
