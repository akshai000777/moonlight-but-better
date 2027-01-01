package com.limelight.binding.input;

import android.content.Context;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;

import com.limelight.binding.input.driver.AbstractController;
import com.limelight.binding.input.driver.UsbDriverListener;
import com.limelight.nvstream.input.KeyboardPacket;
import com.limelight.nvstream.NvConnection;
import com.limelight.nvstream.NvConnectionListener;
import com.limelight.preferences.PreferenceConfiguration;

public class ControllerHandler implements UsbDriverListener {
    private final NvConnection connection;

    public ControllerHandler(Context context, NvConnection connection, NvConnectionListener listener, PreferenceConfiguration config) {
        this.connection = connection;
    }

    public void sendControllerInput(short controllerNumber, short activeGamepadMask, int buttonFlags,
                                     byte leftTrigger, byte rightTrigger,
                                     short leftStickX, short leftStickY,
                                     short rightStickX, short rightStickY) {
        if (connection != null) {
            connection.sendControllerInput(controllerNumber, activeGamepadMask, buttonFlags,
                    leftTrigger, rightTrigger, leftStickX, leftStickY, rightStickX, rightStickY);
        }
    }

    public void sendKeyboardInput(short scancode, boolean isDown) {
        if (connection != null) {
            connection.sendKeyboardInput(scancode, isDown ? KeyboardPacket.KEY_DOWN : KeyboardPacket.KEY_UP, (byte)0, (byte)0);
        }
    }

    public void sendMouseMove(short deltaX, short deltaY) {
        if (connection != null) {
            connection.sendMouseMove(deltaX, deltaY);
        }
    }

    public void sendControllerArrivalEvent(byte controllerNumber, short activeGamepadMask, byte type,
                                            int supportedButtonFlags, short capabilities) {
        if (connection != null) {
            connection.sendControllerArrivalEvent(controllerNumber, activeGamepadMask, type, supportedButtonFlags, capabilities);
        }
    }

    public void stop() {}
    public void destroy() {}
    public void disableSensors() {}
    public void enableSensors() {}

    public boolean handleButtonDown(KeyEvent event) { return false; }
    public boolean handleButtonUp(KeyEvent event) { return false; }
    public boolean handleMotionEvent(MotionEvent event) { return false; }
    public boolean tryHandleTouchpadEvent(MotionEvent event) { return false; }

    @Override
    public void reportControllerState(int controllerId, int buttonFlags, float leftStickX, float leftStickY, float rightStickX, float rightStickY, float leftTrigger, float rightTrigger) {}

    @Override
    public void deviceRemoved(AbstractController controller) {}

    @Override
    public void deviceAdded(AbstractController controller) {}

    public void handleRumble(short controllerNumber, short lowFreqMotor, short highFreqMotor) {}
    public void handleRumbleTriggers(short controllerNumber, short leftTrigger, short rightTrigger) {}
    public void handleSetMotionEventState(short controllerNumber, byte motionType, short reportRateHz) {}
    public void handleSetControllerLED(short controllerNumber, byte r, byte g, byte b) {}

    public static int getAttachedControllerMask(Context context) { return 1; }
    public static boolean isGameControllerDevice(InputDevice device) { return false; }
}
