import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from './controls';
import { Banner, InlineError } from './feedback';
import { Checkbox, OTPInput } from './fields';

vi.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('LinearGradient', props, children as React.ReactNode),
}));
vi.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('BlurView', props, children as React.ReactNode),
}));

describe('mobile UI components', () => {
  it('fires enabled button presses and exposes loading state', () => {
    const onPress = vi.fn();

    void render(
      <Button loading onPress={onPress} testID="save-button" title="Save" />,
    );

    const button = screen.getByTestId('save-button');

    expect(button.props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });

    void fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('updates OTP digits deterministically', () => {
    const onChange = vi.fn();

    void render(<OTPInput onChange={onChange} testID="otp" value="12" />);

    void fireEvent.changeText(screen.getByTestId('otp-hidden-input'), '123456');

    expect(onChange).toHaveBeenCalledWith('123456');
  });

  it('keeps animated controls functional and verification digits accessible', () => {
    const onPress = vi.fn();
    void render(
      <Button onPress={onPress} testID="continue" title="Continue" />,
    );
    void fireEvent.press(screen.getByTestId('continue'));
    expect(onPress).toHaveBeenCalledTimes(1);

    void render(
      <OTPInput disabled onChange={vi.fn()} testID="otp" value="12" />,
    );
    expect(screen.getByTestId('otp').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByTestId('otp-hidden-input').props.value).toBe('12');
    expect(screen.getByTestId('otp-hidden-input').props.editable).toBe(false);
  });

  it('preserves alert roles and text in animated feedback', () => {
    void render(<Banner message="Try again" title="Error" tone="error" />);
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByText('Try again')).toBeDefined();

    void render(<InlineError message="Invalid code" />);
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByText('Invalid code')).toBeDefined();
  });

  it('exposes checkbox checked and disabled accessibility state', () => {
    void render(<Checkbox checked disabled label="Accept terms" />);

    expect(screen.getByRole('checkbox').props.accessibilityState).toMatchObject(
      {
        checked: true,
        disabled: true,
      },
    );
  });
});
