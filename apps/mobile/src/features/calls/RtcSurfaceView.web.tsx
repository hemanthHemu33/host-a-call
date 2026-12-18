import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';
import type { RtcSurfaceView as NativeSurface } from 'react-native-agora';
import { ui } from '@/components/ui/theme';

export function RtcSurfaceView({
  style,
  testID,
}: ComponentProps<typeof NativeSurface>) {
  return (
    <View style={style} testID={testID}>
      <Text style={{ color: ui.color.text.primary }}>
        Video is available in the mobile app.
      </Text>
    </View>
  );
}
