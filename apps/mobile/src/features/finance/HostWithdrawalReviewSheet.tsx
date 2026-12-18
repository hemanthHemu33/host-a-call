import type { RefObject } from 'react';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { BottomSheetWrapper } from '@/components/ui';
import { Button } from '@/components/ui/controls';
import { ui } from '@/components/ui/theme';

type Props = {
  amount: string;
  destination: string;
  onCancel: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
  pending: boolean;
  sheetRef: RefObject<BottomSheetModal | null>;
};

export function HostWithdrawalReviewSheet({
  amount,
  destination,
  onCancel,
  onConfirm,
  onDismiss,
  pending,
  sheetRef,
}: Props) {
  return (
    <BottomSheetWrapper
      ref={sheetRef}
      onDismiss={onDismiss}
      snapPoints={['70%', '90%']}
    >
      <ScrollView
        contentContainerStyle={styles.stack}
        testID="host-withdrawal-review"
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" style={styles.title}>
          Review withdrawal
        </Text>
        <Text style={styles.amount}>{amount}</Text>
        <Text style={styles.body}>To {destination}</Text>
        <Text style={styles.body}>
          Confirm to reserve this amount from your available earnings. Your
          payout status will update in Withdrawal history.
        </Text>
        <Button
          title="Confirm withdrawal"
          loading={pending}
          disabled={pending}
          testID="host-withdrawal-confirm"
          onPress={onConfirm}
        />
        <Button
          title="Edit details"
          variant="secondary"
          disabled={pending}
          onPress={onCancel}
        />
      </ScrollView>
    </BottomSheetWrapper>
  );
}

const styles = StyleSheet.create({
  stack: { gap: ui.spacing[3] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  amount: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.bold,
    fontSize: 28,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
});
