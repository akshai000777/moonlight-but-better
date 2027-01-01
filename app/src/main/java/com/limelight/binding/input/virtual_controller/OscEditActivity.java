package com.limelight.binding.input.virtual_controller;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import com.limelight.R;

public class OscEditActivity extends Activity {

    private VirtualController virtualController;
    private VirtualControllerElement selectedElement;
    private View opacityPanel;
    private SeekBar opacitySeekBar;
    private TextView opacityLabel;

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
    }

    private void hideSystemUi() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_osc_edit);

        FrameLayout container = findViewById(R.id.osc_edit_container);
        
        // We pass null for ControllerHandler because we don't need to send input in editor
        virtualController = new VirtualController(null, container, this);
        virtualController.show();

        opacityPanel = findViewById(R.id.opacity_control_panel);
        opacitySeekBar = findViewById(R.id.seekbar_element_opacity);
        opacityLabel = findViewById(R.id.txt_opacity_label);

        virtualController.setElementInteractionListener(element -> {
            selectedElement = element;
            opacityPanel.setVisibility(View.VISIBLE);
            opacitySeekBar.setProgress(element.getOpacity());
            opacityLabel.setText("Selected Element Opacity: " + element.getOpacity() + "%");
        });

        opacitySeekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                if (selectedElement != null && fromUser) {
                    selectedElement.setOpacity(progress);
                    opacityLabel.setText("Selected Element Opacity: " + progress + "%");
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar seekBar) {}

            @Override
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        
        Button layoutToggle = findViewById(R.id.btn_osc_layout_toggle);
        layoutToggle.setText(virtualController.getLayoutMode() == VirtualController.LayoutMode.Keyboard ? "Layout: Keyboard" : "Layout: Gamepad");

        // Start in Move mode by default
        virtualController.setControllerMode(VirtualController.ControllerMode.MoveButtons);

        findViewById(R.id.btn_osc_mode_move).setOnClickListener(v -> virtualController.setControllerMode(VirtualController.ControllerMode.MoveButtons));

        findViewById(R.id.btn_osc_mode_resize).setOnClickListener(v -> virtualController.setControllerMode(VirtualController.ControllerMode.ResizeButtons));

        findViewById(R.id.btn_osc_layout_toggle).setOnClickListener(v -> {
            if (virtualController.getLayoutMode() == VirtualController.LayoutMode.Gamepad) {
                virtualController.setLayoutMode(VirtualController.LayoutMode.Keyboard);
                ((Button)v).setText("Layout: Keyboard");
            } else {
                virtualController.setLayoutMode(VirtualController.LayoutMode.Gamepad);
                ((Button)v).setText("Layout: Gamepad");
            }
        });

        findViewById(R.id.btn_osc_save).setOnClickListener(v -> {
            new VirtualControllerConfigurationLoader(this).saveConfiguration(virtualController);
            virtualController.setControllerMode(VirtualController.ControllerMode.Active);
            finish();
        });
    }
}
