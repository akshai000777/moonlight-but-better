package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

/**
 * Hosts the AetherStream overlay chrome on top of the stream:
 * the mode dock (Control / Keyboard / 3D Pad), Keyboard Mode and 3D Controller Mode.
 *
 * Control Mode is the restyled native on-screen controller, so switching modes simply shows or
 * hides the stock OSC elements and adds the corresponding overlay.
 */
public class AetherOverlay extends FrameLayout {
    private final VirtualController controller;
    private final FrameLayout root;
    private final AetherDock dock;
    private final boolean hapticsEnabled;

    private AetherKeyboardOverlay keyboardOverlay;
    private Controller3DOverlay controller3DOverlay;

    public AetherOverlay(Context context, VirtualController controller, FrameLayout root) {
        super(context);
        this.controller = controller;
        this.root = root;
        this.hapticsEnabled = AetherSettings.isHapticsEnabled(context);

        setFocusable(false);
        setClickable(false);

        dock = new AetherDock(context, new AetherDock.Listener() {
            @Override
            public void onModeSelected(AetherDock.Mode mode) {
                selectMode(mode);
            }
        });
        dock.setPodAvailable(AetherDock.Mode.KEYBOARD, AetherSettings.isKeyboardEnabled(context));
        dock.setPodAvailable(AetherDock.Mode.CONTROLLER_3D, AetherSettings.isController3DEnabled(context));
    }

    public void attach() {
        if (root == null || getParent() != null) {
            return;
        }
        root.addView(this, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout.LayoutParams dockParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dockParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        int margin = Math.round(AetherTheme.dp(getContext(), 14));
        dockParams.setMargins(0, 0, 0, margin);
        addView(dock, dockParams);

        dock.animate().alpha(0f).translationY(AetherTheme.dp(getContext(), 20)).setDuration(1)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        dock.animate().alpha(1f).translationY(0f)
                                .setDuration(AetherTheme.PANEL_MS).start();
                    }
                }).start();
    }

    public void detach() {
        closeKeyboard();
        closeController3D();
        if (getParent() instanceof ViewGroup) {
            ((ViewGroup) getParent()).removeView(this);
        }
    }

    public void selectMode(AetherDock.Mode mode) {
        switch (mode) {
            case KEYBOARD:
                closeController3D();
                openKeyboard();
                break;
            case CONTROLLER_3D:
                closeKeyboard();
                openController3D();
                break;
            case CONTROL:
            default:
                closeKeyboard();
                closeController3D();
                setOscVisible(true);
                dock.setActiveMode(AetherDock.Mode.CONTROL);
                break;
        }
    }

    private void openKeyboard() {
        if (!AetherSettings.isKeyboardEnabled(getContext())) {
            return;
        }
        if (keyboardOverlay != null) {
            return;
        }
        setOscVisible(false);
        keyboardOverlay = new AetherKeyboardOverlay(getContext(), controller,
                new AetherKeyboardOverlay.Listener() {
                    @Override
                    public void onClosed() {
                        closeKeyboard();
                        setOscVisible(true);
                        dock.setActiveMode(AetherDock.Mode.CONTROL);
                    }
                });
        addView(keyboardOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        keyboardOverlay.animateIn();
        dock.setActiveMode(AetherDock.Mode.KEYBOARD);
    }

    private void closeKeyboard() {
        if (keyboardOverlay == null) {
            return;
        }
        keyboardOverlay.close();
        removeView(keyboardOverlay);
        keyboardOverlay = null;
    }

    private void openController3D() {
        if (!AetherSettings.isController3DEnabled(getContext())) {
            return;
        }
        if (controller3DOverlay != null) {
            return;
        }
        setOscVisible(false);
        controller3DOverlay = new Controller3DOverlay(getContext(), controller,
                new Controller3DOverlay.Listener() {
                    @Override
                    public void onClosed() {
                        closeController3D();
                        setOscVisible(true);
                        dock.setActiveMode(AetherDock.Mode.CONTROL);
                    }
                });
        addView(controller3DOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        controller3DOverlay.animateIn();
        dock.setActiveMode(AetherDock.Mode.CONTROLLER_3D);
    }

    private void closeController3D() {
        if (controller3DOverlay == null) {
            return;
        }
        controller3DOverlay.releaseAll();
        removeView(controller3DOverlay);
        controller3DOverlay = null;
    }

    /** Shows/hides the native on-screen controller elements without hiding the whole container. */
    private void setOscVisible(boolean visible) {
        FrameLayout container = controller.getContainer();
        if (container == null) {
            return;
        }
        for (int i = 0; i < container.getChildCount(); i++) {
            View child = container.getChildAt(i);
            if (!(child instanceof VirtualControllerElement)) {
                continue;
            }
            VirtualControllerElement element = (VirtualControllerElement) child;
            if (!visible) {
                child.setVisibility(GONE);
            } else {
                boolean inLayout = element.getLayoutMode() == controller.getLayoutMode()
                        || element.getLayoutMode() == VirtualController.LayoutMode.Always;
                child.setVisibility(inLayout ? VISIBLE : GONE);
            }
        }
    }

    public boolean isModeOverlayVisible() {
        return keyboardOverlay != null || controller3DOverlay != null;
    }

    public AetherDock getDock() {
        return dock;
    }

    public boolean isHapticsEnabled() {
        return hapticsEnabled;
    }
}
