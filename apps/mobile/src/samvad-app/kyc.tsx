import { useEffect, useState } from 'react';
import { useLegacySamvadRouter as useRouter } from './navigation';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSamvadAuthStore } from '@/samvad/auth-state';
import {
  Body,
  GlassCard,
  Notice,
  PrimaryButton,
  SamvadScreen,
  SetupProgress,
  Title,
} from '@/samvad/ui';

const documentTypes = [
  'PAN Card',
  'Aadhaar Card',
  'Passport',
  'Voter ID',
  'Driving License',
] as const;

export default function KycScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const [selectedDocumentType, setSelectedDocumentType] = useState<
    (typeof documentTypes)[number] | null
  >(null);
  const [isDocumentTypeMenuOpen, setIsDocumentTypeMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) {
      router.replace('/sign-in');
      return;
    }

    if (session.user.role !== 'HOST') {
      router.replace('/account');
      return;
    }

    if (
      session.profile?.voiceIntroSubmitted !== true &&
      typeof session.profile?.voiceIntroUrl !== 'string'
    ) {
      router.replace('/voice-upload');
    }
  }, [router, session]);

  const selectDocumentType = (documentType: (typeof documentTypes)[number]) => {
    setSelectedDocumentType(documentType);
    setIsDocumentTypeMenuOpen(false);
    setNotice(null);
  };

  const showUploadPlaceholder = () => {
    if (selectedDocumentType === null) {
      setNotice('Choose the document type you want to upload first.');
      return;
    }

    setNotice(
      `${selectedDocumentType} selected. Secure document picking and upload will be connected in the KYC integration.`,
    );
  };

  return (
    <SamvadScreen>
      <SetupProgress current={6} total={6} />
      <Title>KYC verification</Title>
      <Body>
        Upload one government-issued identity document for the Host review. Your
        document is used only to verify your account.
      </Body>
      <GlassCard>
        <Text style={styles.fieldLabel}>Identity document</Text>
        <Pressable
          accessibilityLabel="Identity document type"
          accessibilityRole="button"
          onPress={() => {
            setIsDocumentTypeMenuOpen((open) => !open);
          }}
          testID="kyc-document-type"
          style={({ pressed }) => [
            styles.select,
            isDocumentTypeMenuOpen && styles.selectOpen,
            pressed && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.selectText,
              selectedDocumentType === null && styles.placeholder,
            ]}
          >
            {selectedDocumentType ?? 'Select document type'}
          </Text>
          <Text style={styles.chevron}>⌄</Text>
        </Pressable>
        {isDocumentTypeMenuOpen ? (
          <View accessibilityRole="menu" style={styles.menu}>
            {documentTypes.map((documentType) => (
              <Pressable
                accessibilityRole="menuitem"
                key={documentType}
                onPress={() => {
                  selectDocumentType(documentType);
                }}
                style={({ pressed }) => [
                  styles.menuItem,
                  selectedDocumentType === documentType &&
                    styles.menuItemSelected,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.menuItemText,
                    selectedDocumentType === documentType &&
                      styles.menuItemTextSelected,
                  ]}
                >
                  {documentType}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.uploadPlaceholder}>
          <View style={styles.fileIcon}>
            <Text style={styles.fileIconText}>ID</Text>
          </View>
          <View style={styles.uploadCopy}>
            <Text style={styles.uploadTitle}>Upload your document</Text>
            <Text style={styles.uploadHint}>PDF, JPG or PNG · up to 10 MB</Text>
          </View>
        </View>
      </GlassCard>
      {notice === null ? null : <Notice>{notice}</Notice>}
      <PrimaryButton onPress={showUploadPlaceholder}>
        Upload document
      </PrimaryButton>
      <Body>
        Please ensure the document is clear, valid, and belongs to you.
      </Body>
    </SamvadScreen>
  );
}

const styles = StyleSheet.create({
  chevron: {
    color: '#9f275a',
    fontSize: 24,
    lineHeight: 24,
  },
  fieldLabel: {
    color: '#4e3d47',
    fontSize: 14,
    fontWeight: '700',
  },
  fileIcon: {
    alignItems: 'center',
    backgroundColor: 'rgba(201,54,116,0.12)',
    borderRadius: 16,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  fileIconText: {
    color: '#c93674',
    fontSize: 13,
    fontWeight: '800',
  },
  menu: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderColor: '#dfcbd5',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuItem: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  menuItemSelected: {
    backgroundColor: 'rgba(201,54,116,0.1)',
  },
  menuItemText: {
    color: '#4e3d47',
    fontSize: 16,
    fontWeight: '600',
  },
  menuItemTextSelected: {
    color: '#9f275a',
  },
  placeholder: {
    color: '#7f6b76',
    fontWeight: '400',
  },
  pressed: {
    opacity: 0.8,
  },
  select: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderColor: '#dfcbd5',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  selectOpen: {
    borderColor: '#c93674',
  },
  selectText: {
    color: '#241b21',
    fontSize: 16,
    fontWeight: '600',
  },
  uploadCopy: {
    flex: 1,
    gap: 3,
  },
  uploadHint: {
    color: '#8c7483',
    fontSize: 13,
  },
  uploadPlaceholder: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.36)',
    borderColor: 'rgba(201,54,116,0.24)',
    borderRadius: 16,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  uploadTitle: {
    color: '#4e3d47',
    fontSize: 16,
    fontWeight: '700',
  },
});
