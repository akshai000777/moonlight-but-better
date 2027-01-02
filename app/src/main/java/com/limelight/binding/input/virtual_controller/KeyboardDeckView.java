package com.limelight.binding.input.virtual_controller;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.util.SparseArray;
import android.util.SparseIntArray;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Skeuomorphic on-screen keyboard deck.
 *
 * Sculpted keycaps on a brushed deck plate, four hardware finishes, sticky modifiers and two
 * layouts (full 75% deck and a compact game-keys cluster). Key events are translated through
 * Moonlight's {@code KeyboardTranslator}, so they type into the host PC exactly like a real
 * keyboard.
 */
public class KeyboardDeckView extends View {
    public static final int DECK_FULL = 0;
    public static final int DECK_GAME = 1;

    private static final int STYLE_DEFAULT = 0;
    private static final int STYLE_MODIFIER = 1;
    private static final int STYLE_ACCENT = 2;
    private static final int STYLE_DANGER = 3;

    private static final int MAX_POINTERS = 10;

    private static class Key {
        final String label;
        final int androidKeyCode;
        final float units;
        final int style;
        final boolean sticky;

        Key(String label, int androidKeyCode, float units, int style, boolean sticky) {
            this.label = label;
            this.androidKeyCode = androidKeyCode;
            this.units = units;
            this.style = style;
            this.sticky = sticky;
        }
    }

    private static class Row {
        final List<Key> keys = new ArrayList<>();
        final float heightFactor;

        Row(float heightFactor) {
            this.heightFactor = heightFactor;
        }

        Row add(Key key) {
            keys.add(key);
            return this;
        }
    }

    // Palette for the current finish
    private int plateTop = 0xFF1E232C;
    private int plateBottom = 0xFF151820;
    private int keyTop = 0xFF2A2F3A;
    private int keyBottom = 0xFF14171E;
    private int legend = 0xFFE8EDF7;

    private final VirtualController controller;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF scratch = new RectF();

    private final List<Row> rows = new ArrayList<>();
    private final List<Key> flatKeys = new ArrayList<>();
    private final Set<Integer> pressedIndices = new HashSet<>();
    private final List<RectF> keyRects = new ArrayList<>();
    private final SparseIntArray pointerToKey = new SparseIntArray(MAX_POINTERS);
    private final Set<Integer> latched = new HashSet<>();

    private int deckMode = DECK_FULL;
    private boolean stickyEnabled = true;
    private boolean hapticsEnabled = true;

    public KeyboardDeckView(Context context, VirtualController controller) {
        super(context);
        this.controller = controller;

        textPaint.setTypeface(AetherTheme.display());
        textPaint.setTextAlign(Paint.Align.CENTER);
        setFocusable(false);
        setClickable(true);
        applyTheme(AetherSettings.keyboardTheme(context));
        stickyEnabled = AetherSettings.isStickyModifiersEnabled(context);
        hapticsEnabled = AetherSettings.isHapticsEnabled(context);
        buildDeck(deckMode);
    }

    public void setDeckMode(int mode) {
        if (deckMode == mode) {
            return;
        }
        releaseAll();
        deckMode = mode;
        buildDeck(mode);
        requestLayout();
        invalidate();
    }

    public int getDeckMode() {
        return deckMode;
    }

    public void applyTheme(String theme) {
        if (AetherSettings.THEME_CREAM.equals(theme)) {
            plateTop = 0xFFD9D4C7;
            plateBottom = 0xFFBEB7A7;
            keyTop = 0xFFF5F1E8;
            keyBottom = 0xFFCFC7B6;
            legend = 0xFF3A352C;
        } else if (AetherSettings.THEME_ALUMINIUM.equals(theme)) {
            plateTop = 0xFF626A78;
            plateBottom = 0xFF444B57;
            keyTop = 0xFF8A93A3;
            keyBottom = 0xFF5B6473;
            legend = 0xFFF2F6FF;
        } else if (AetherSettings.THEME_MIDNIGHT.equals(theme)) {
            plateTop = 0xFF111524;
            plateBottom = 0xFF090C16;
            keyTop = 0xFF1E2540;
            keyBottom = 0xFF0D1120;
            legend = 0xFFDCE4FF;
        } else {
            plateTop = 0xFF1E232C;
            plateBottom = 0xFF151820;
            keyTop = 0xFF2A2F3A;
            keyBottom = 0xFF14171E;
            legend = 0xFFE8EDF7;
        }
        invalidate();
    }

    private void buildDeck(int mode) {
        rows.clear();
        if (mode == DECK_GAME) {
            buildGameDeck();
        } else {
            buildFullDeck();
        }
        flatKeys.clear();
        for (Row row : rows) {
            flatKeys.addAll(row.keys);
        }
        pressedIndices.clear();
    }

    private void buildFullDeck() {
        Row function = new Row(0.72f);
        function.add(new Key("ESC", KeyEvent.KEYCODE_ESCAPE, 1.25f, STYLE_DANGER, false));
        for (int i = 1; i <= 12; i++) {
            function.add(new Key("F" + i, KeyEvent.KEYCODE_F1 + (i - 1), 1f, STYLE_DEFAULT, false));
        }
        rows.add(function);

        Row numbers = new Row(1f);
        numbers.add(new Key("~", KeyEvent.KEYCODE_GRAVE, 1f, STYLE_DEFAULT, false));
        int[] digits = {KeyEvent.KEYCODE_1, KeyEvent.KEYCODE_2, KeyEvent.KEYCODE_3, KeyEvent.KEYCODE_4,
                KeyEvent.KEYCODE_5, KeyEvent.KEYCODE_6, KeyEvent.KEYCODE_7, KeyEvent.KEYCODE_8,
                KeyEvent.KEYCODE_9, KeyEvent.KEYCODE_0};
        String[] digitLabels = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "0"};
        for (int i = 0; i < digits.length; i++) {
            numbers.add(new Key(digitLabels[i], digits[i], 1f, STYLE_DEFAULT, false));
        }
        numbers.add(new Key("-", KeyEvent.KEYCODE_MINUS, 1f, STYLE_DEFAULT, false));
        numbers.add(new Key("=", KeyEvent.KEYCODE_EQUALS, 1f, STYLE_DEFAULT, false));
        numbers.add(new Key("BKSP", KeyEvent.KEYCODE_DEL, 2f, STYLE_MODIFIER, false));
        rows.add(numbers);

        Row qwerty = new Row(1f);
        qwerty.add(new Key("TAB", KeyEvent.KEYCODE_TAB, 1.5f, STYLE_MODIFIER, false));
        int[] qwertyCodes = {KeyEvent.KEYCODE_Q, KeyEvent.KEYCODE_W, KeyEvent.KEYCODE_E,
                KeyEvent.KEYCODE_R, KeyEvent.KEYCODE_T, KeyEvent.KEYCODE_Y, KeyEvent.KEYCODE_U,
                KeyEvent.KEYCODE_I, KeyEvent.KEYCODE_O, KeyEvent.KEYCODE_P,
                KeyEvent.KEYCODE_LEFT_BRACKET, KeyEvent.KEYCODE_RIGHT_BRACKET};
        String[] qwertyLabels = {"Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]"};
        for (int i = 0; i < qwertyCodes.length; i++) {
            qwerty.add(new Key(qwertyLabels[i], qwertyCodes[i], 1f, STYLE_DEFAULT, false));
        }
        qwerty.add(new Key("\\", KeyEvent.KEYCODE_BACKSLASH, 1.5f, STYLE_DEFAULT, false));
        rows.add(qwerty);

        Row home = new Row(1f);
        home.add(new Key("CAPS", KeyEvent.KEYCODE_CAPS_LOCK, 1.75f, STYLE_MODIFIER, false));
        int[] homeCodes = {KeyEvent.KEYCODE_A, KeyEvent.KEYCODE_S, KeyEvent.KEYCODE_D,
                KeyEvent.KEYCODE_F, KeyEvent.KEYCODE_G, KeyEvent.KEYCODE_H, KeyEvent.KEYCODE_J,
                KeyEvent.KEYCODE_K, KeyEvent.KEYCODE_L, KeyEvent.KEYCODE_SEMICOLON,
                KeyEvent.KEYCODE_APOSTROPHE};
        String[] homeLabels = {"A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'"};
        for (int i = 0; i < homeCodes.length; i++) {
            home.add(new Key(homeLabels[i], homeCodes[i], 1f, STYLE_DEFAULT, false));
        }
        home.add(new Key("ENTER", KeyEvent.KEYCODE_ENTER, 2.25f, STYLE_ACCENT, false));
        rows.add(home);

        Row bottom = new Row(1f);
        bottom.add(new Key("SHIFT", KeyEvent.KEYCODE_SHIFT_LEFT, 2.25f, STYLE_MODIFIER, true));
        int[] bottomCodes = {KeyEvent.KEYCODE_Z, KeyEvent.KEYCODE_X, KeyEvent.KEYCODE_C,
                KeyEvent.KEYCODE_V, KeyEvent.KEYCODE_B, KeyEvent.KEYCODE_N, KeyEvent.KEYCODE_M,
                KeyEvent.KEYCODE_COMMA, KeyEvent.KEYCODE_PERIOD, KeyEvent.KEYCODE_SLASH};
        String[] bottomLabels = {"Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"};
        for (int i = 0; i < bottomCodes.length; i++) {
            bottom.add(new Key(bottomLabels[i], bottomCodes[i], 1f, STYLE_DEFAULT, false));
        }
        bottom.add(new Key("SHIFT", KeyEvent.KEYCODE_SHIFT_RIGHT, 1.75f, STYLE_MODIFIER, true));
        bottom.add(new Key("^", KeyEvent.KEYCODE_DPAD_UP, 1f, STYLE_MODIFIER, false));
        rows.add(bottom);

        Row modifiers = new Row(1f);
        modifiers.add(new Key("CTRL", KeyEvent.KEYCODE_CTRL_LEFT, 1.25f, STYLE_MODIFIER, true));
        modifiers.add(new Key("WIN", KeyEvent.KEYCODE_META_LEFT, 1.25f, STYLE_MODIFIER, true));
        modifiers.add(new Key("ALT", KeyEvent.KEYCODE_ALT_LEFT, 1.25f, STYLE_MODIFIER, true));
        modifiers.add(new Key("SPACE", KeyEvent.KEYCODE_SPACE, 6.25f, STYLE_DEFAULT, false));
        modifiers.add(new Key("ALT", KeyEvent.KEYCODE_ALT_RIGHT, 1f, STYLE_MODIFIER, true));
        modifiers.add(new Key("<", KeyEvent.KEYCODE_DPAD_LEFT, 1f, STYLE_MODIFIER, false));
        modifiers.add(new Key("v", KeyEvent.KEYCODE_DPAD_DOWN, 1f, STYLE_MODIFIER, false));
        modifiers.add(new Key(">", KeyEvent.KEYCODE_DPAD_RIGHT, 1f, STYLE_MODIFIER, false));
        rows.add(modifiers);
    }

    private void buildGameDeck() {
        Row hotbar = new Row(1f);
        hotbar.add(new Key("ESC", KeyEvent.KEYCODE_ESCAPE, 1.4f, STYLE_DANGER, false));
        int[] digits = {KeyEvent.KEYCODE_1, KeyEvent.KEYCODE_2, KeyEvent.KEYCODE_3, KeyEvent.KEYCODE_4,
                KeyEvent.KEYCODE_5, KeyEvent.KEYCODE_6, KeyEvent.KEYCODE_7, KeyEvent.KEYCODE_8,
                KeyEvent.KEYCODE_9};
        for (int i = 0; i < digits.length; i++) {
            hotbar.add(new Key(String.valueOf(i + 1), digits[i], 1f, STYLE_ACCENT, false));
        }
        hotbar.add(new Key("MAP", KeyEvent.KEYCODE_M, 1.6f, STYLE_DEFAULT, false));
        rows.add(hotbar);

        Row actions = new Row(1f);
        actions.add(new Key("TAB", KeyEvent.KEYCODE_TAB, 1.4f, STYLE_MODIFIER, false));
        actions.add(new Key("Q", KeyEvent.KEYCODE_Q, 1f, STYLE_DEFAULT, false));
        actions.add(new Key("W", KeyEvent.KEYCODE_W, 1f, STYLE_ACCENT, false));
        actions.add(new Key("E", KeyEvent.KEYCODE_E, 1f, STYLE_DEFAULT, false));
        actions.add(new Key("R", KeyEvent.KEYCODE_R, 1f, STYLE_DEFAULT, false));
        actions.add(new Key("T", KeyEvent.KEYCODE_T, 1f, STYLE_DEFAULT, false));
        actions.add(new Key("INV", KeyEvent.KEYCODE_I, 1.6f, STYLE_DEFAULT, false));
        actions.add(new Key("CHAT", KeyEvent.KEYCODE_ENTER, 1.6f, STYLE_ACCENT, false));
        rows.add(actions);

        Row movement = new Row(1f);
        movement.add(new Key("SPRINT", KeyEvent.KEYCODE_SHIFT_LEFT, 1.8f, STYLE_MODIFIER, true));
        movement.add(new Key("A", KeyEvent.KEYCODE_A, 1f, STYLE_ACCENT, false));
        movement.add(new Key("S", KeyEvent.KEYCODE_S, 1f, STYLE_ACCENT, false));
        movement.add(new Key("D", KeyEvent.KEYCODE_D, 1f, STYLE_ACCENT, false));
        movement.add(new Key("F", KeyEvent.KEYCODE_F, 1f, STYLE_DEFAULT, false));
        movement.add(new Key("G", KeyEvent.KEYCODE_G, 1f, STYLE_DEFAULT, false));
        movement.add(new Key("V", KeyEvent.KEYCODE_V, 1.6f, STYLE_DEFAULT, false));
        rows.add(movement);

        Row stance = new Row(1f);
        stance.add(new Key("CROUCH", KeyEvent.KEYCODE_CTRL_LEFT, 1.6f, STYLE_MODIFIER, true));
        stance.add(new Key("ALT", KeyEvent.KEYCODE_ALT_LEFT, 1.2f, STYLE_MODIFIER, true));
        stance.add(new Key("JUMP", KeyEvent.KEYCODE_SPACE, 5.2f, STYLE_ACCENT, false));
        stance.add(new Key("SLIDE", KeyEvent.KEYCODE_C, 1.4f, STYLE_DEFAULT, false));
        rows.add(stance);
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int width = MeasureSpec.getSize(widthMeasureSpec);
        int height = MeasureSpec.getSize(heightMeasureSpec);
        if (height == 0) {
            height = Math.round(AetherTheme.dp(getContext(), 220));
        }
        setMeasuredDimension(width, height);
    }

    private int deckPadding() {
        return Math.round(AetherTheme.dp(getContext(), 8));
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        layoutKeys(w, h);
    }

    private void layoutKeys(int width, int height) {
        keyRects.clear();
        int padding = deckPadding();
        float totalFactor = 0f;
        for (Row row : rows) {
            totalFactor += row.heightFactor;
        }
        if (totalFactor <= 0f || rows.isEmpty()) {
            return;
        }

        float availableHeight = height - padding * 2f;
        float gap = Math.max(2f, AetherTheme.dp(getContext(), 1.6f));
        float y = padding;
        for (Row row : rows) {
            float rowHeight = (availableHeight * row.heightFactor / totalFactor)
                    - gap * (rows.size() - 1) / rows.size();
            rowHeight = Math.max(AetherTheme.dp(getContext(), 22), rowHeight);

            float rowUnits = 0f;
            for (Key key : row.keys) {
                rowUnits += key.units;
            }
            float availableWidth = width - padding * 2f - gap * (row.keys.size() - 1);
            float unitWidth = rowUnits > 0f ? availableWidth / rowUnits : 0f;

            float x = padding;
            for (Key key : row.keys) {
                float keyWidth = unitWidth * key.units;
                keyRects.add(new RectF(x, y, x + keyWidth, y + rowHeight));
                x += keyWidth + gap;
            }
            y += rowHeight + gap;
        }
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);

        float plateRadius = AetherTheme.dp(getContext(), 8);
        scratch.set(0, 0, getWidth(), getHeight());
        AetherTheme.drawVerticalFill(canvas, scratch, plateRadius, plateTop, plateBottom);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, AetherTheme.dp(getContext(), 1)));
        paint.setColor(0x33FFFFFF);
        canvas.drawRoundRect(scratch, plateRadius, plateRadius, paint);

        // Deck top specular highlight
        paint.setColor(0x40FFFFFF);
        canvas.drawLine(plateRadius, paint.getStrokeWidth(), getWidth() - plateRadius,
                paint.getStrokeWidth(), paint);

        for (int index = 0; index < flatKeys.size() && index < keyRects.size(); index++) {
            drawKey(canvas, keyRects.get(index), flatKeys.get(index), index);
        }
    }

    private void drawKey(Canvas canvas, RectF bounds, Key key, int keyIndex) {
        boolean pressed = pressedIndices.contains(keyIndex);
        boolean sticky = key.sticky && latched.contains(key.androidKeyCode);

        float radius = Math.round(AetherTheme.dp(getContext(), 5));
        float sink = pressed ? AetherTheme.dp(getContext(), 2) : 0f;

        // Keycap shell (the visible side wall)
        RectF shell = new RectF(bounds.left, bounds.top + sink, bounds.right, bounds.bottom + sink);
        AetherTheme.drawVerticalFill(canvas, shell, radius, 0xFF1A1E26, 0xFF0C0E13);

        // Cap face
        float inset = Math.max(1f, AetherTheme.dp(getContext(), 1.5f));
        RectF face = new RectF(shell.left + inset, shell.top + inset, shell.right - inset,
                shell.bottom - inset * 2f);

        int faceTop = keyTop;
        int faceBottom = keyBottom;
        if (pressed) {
            faceTop = 0xFF0F1218;
            faceBottom = 0xFF0A0C11;
        } else if (sticky) {
            faceTop = 0xFF243642;
            faceBottom = 0xFF111A22;
        }
        AetherTheme.drawVerticalFill(canvas, face, radius - 1f, faceTop, faceBottom);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, AetherTheme.dp(getContext(), 0.8f)));
        paint.setColor(sticky ? AetherTheme.PRIMARY : 0x33FFFFFF);
        canvas.drawRoundRect(face, radius - 1f, radius - 1f, paint);

        if (pressed || sticky) {
            paint.setStrokeWidth(Math.max(1f, AetherTheme.dp(getContext(), 1.6f)));
            paint.setColor(AetherTheme.alpha(AetherTheme.PRIMARY, pressed ? 0.30f : 0.55f));
            canvas.drawRoundRect(face, radius - 1f, radius - 1f, paint);
        }

        // Legend
        int legendColor = sticky ? AetherTheme.PRIMARY : legend;
        if (key.style == STYLE_DANGER) {
            legendColor = AetherTheme.DANGER;
        } else if (key.style == STYLE_ACCENT && !sticky) {
            legendColor = AetherTheme.PRIMARY;
        }

        String label = key.label;
        float maxTextWidth = face.width() - AetherTheme.dp(getContext(), 6);
        float textSize = face.height() * 0.42f;
        textPaint.setTypeface(key.label.length() > 1 ? AetherTheme.display() : AetherTheme.body());
        textPaint.setTextSize(textSize);
        while (textPaint.measureText(label) > maxTextWidth && textSize > AetherTheme.dp(getContext(), 7)) {
            textSize -= AetherTheme.dp(getContext(), 0.6f);
            textPaint.setTextSize(textSize);
        }

        textPaint.setColor(legendColor);
        float verticalOffset = -(textPaint.descent() + textPaint.ascent()) / 2f;
        canvas.drawText(label, face.centerX(), face.centerY() + verticalOffset, textPaint);
    }

    private Key keyAt(int index) {
        return index >= 0 && index < flatKeys.size() ? flatKeys.get(index) : null;
    }

    private int findKeyIndex(float x, float y) {
        for (int i = 0; i < keyRects.size(); i++) {
            if (keyRects.get(i).contains(x, y)) {
                return i;
            }
        }
        return -1;
    }

    private void sendKey(int androidKeyCode, boolean down) {
        short scancode = controller.getKeyboardTranslator().translate(androidKeyCode, -1);
        if (scancode != 0) {
            controller.sendKeyboardInput(scancode, down);
        }
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        int pointerIndex = event.getActionIndex();

        switch (action) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN: {
                int keyIndex = findKeyIndex(event.getX(pointerIndex), event.getY(pointerIndex));
                if (keyIndex < 0) {
                    return true;
                }
                Key key = keyAt(keyIndex);
                if (key == null) {
                    return true;
                }
                performClick();
                if (key.sticky && stickyEnabled) {
                    if (latched.contains(key.androidKeyCode)) {
                        latched.remove(key.androidKeyCode);
                        sendKey(key.androidKeyCode, false);
                    } else {
                        latched.add(key.androidKeyCode);
                        sendKey(key.androidKeyCode, true);
                    }
                } else {
                    pointerToKey.put(event.getPointerId(pointerIndex), keyIndex);
                    pressedIndices.add(keyIndex);
                    sendKey(key.androidKeyCode, true);
                }
                AetherTheme.haptic(this, hapticsEnabled);
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                for (int i = 0; i < event.getPointerCount(); i++) {
                    int pointerId = event.getPointerId(i);
                    int recorded = pointerToKey.get(pointerId, -1);
                    if (recorded < 0) {
                        continue;
                    }
                    int current = findKeyIndex(event.getX(i), event.getY(i));
                    if (current != recorded) {
                        Key previous = keyAt(recorded);
                        if (previous != null && !previous.sticky) {
                            sendKey(previous.androidKeyCode, false);
                        }
                        pressedIndices.remove(recorded);
                        if (current >= 0) {
                            Key next = keyAt(current);
                            if (next != null && !next.sticky) {
                                pressedIndices.add(current);
                                sendKey(next.androidKeyCode, true);
                            }
                            pointerToKey.put(pointerId, current);
                        } else {
                            pointerToKey.delete(pointerId);
                        }
                        invalidate();
                    }
                }
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_UP:
            case MotionEvent.ACTION_CANCEL: {
                int pointerId = event.getPointerId(pointerIndex);
                int recorded = pointerToKey.get(pointerId, -1);
                if (recorded >= 0) {
                    Key key = keyAt(recorded);
                    if (key != null && !key.sticky) {
                        sendKey(key.androidKeyCode, false);
                    }
                    pressedIndices.remove(recorded);
                    pointerToKey.delete(pointerId);
                    invalidate();
                }
                return true;
            }
        }
        return false;
    }

    @Override
    public boolean performClick() {
        return super.performClick();
    }

    /** Lifts every latched modifier and pressed key (used when the deck is dismissed). */
    public void releaseAll() {
        for (int i = 0; i < pointerToKey.size(); i++) {
            Key key = keyAt(pointerToKey.valueAt(i));
            if (key != null && !key.sticky) {
                sendKey(key.androidKeyCode, false);
            }
        }
        pointerToKey.clear();
        pressedIndices.clear();
        for (Integer keyCode : new ArrayList<>(latched)) {
            sendKey(keyCode, false);
        }
        latched.clear();
        invalidate();
    }

    public void setHapticsEnabled(boolean enabled) {
        this.hapticsEnabled = enabled;
    }

    public void setStickyEnabled(boolean enabled) {
        this.stickyEnabled = enabled;
        if (!enabled) {
            for (Integer keyCode : new ArrayList<>(latched)) {
                sendKey(keyCode, false);
            }
            latched.clear();
            invalidate();
        }
    }
}
