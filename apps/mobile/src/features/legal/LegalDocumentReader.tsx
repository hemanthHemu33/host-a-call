import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import {
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { ScrollScreen } from '@/components/layout';
import { BackHeader } from '@/components/ui/navigation';
import {
  ErrorState,
  LegalContent,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { mobileRuntimeConfig } from '@/config/runtime';
import {
  getLegalDocument,
  legalDocumentTitles,
  type LegalDocumentKey,
} from './legal-documents.api';

export function LegalDocumentReader({
  documentKey,
  onBack,
  styles,
  revision,
}: {
  documentKey: LegalDocumentKey;
  revision?: unknown;
  onBack: () => void;
  styles: {
    badgeWrap: StyleProp<ViewStyle>;
    legalSection: StyleProp<ViewStyle>;
    legalSectionTitle: StyleProp<TextStyle>;
    helper: StyleProp<TextStyle>;
  };
}) {
  const live = mobileRuntimeConfig.providerMode !== 'mock';
  const document = useQuery({
    queryKey:
      revision === undefined
        ? ['legal-document', documentKey, live]
        : ['legal-document', documentKey, live, revision],
    queryFn: ({ signal }) => getLegalDocument(documentKey, signal, revision),
    enabled: live,
    staleTime: 30_000,
    gcTime: 300_000,
    retry: false,
  });
  const content = document.data?.content;
  return (
    <ScrollScreen testID={`legal-${documentKey}-screen`}>
      <StatusBar hidden />
      <BackHeader onPress={onBack} title="Legal" />
      {live && document.isPending ? (
        <Skeleton />
      ) : document.isError ? (
        <ErrorState
          title="Could not load document"
          message="Please check your connection and try again."
          onRetry={() => {
            void document.refetch();
          }}
        />
      ) : content ? (
        <LegalContent title={content.title}>
          <View style={styles.badgeWrap}>
            <StatusBadge label={content.version} tone="info" />
            <StatusBadge
              label={`Effective ${new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(content.effectiveDateIso))}`}
              tone="success"
            />
          </View>
          {content.sections.map((section, sectionIndex) => (
            <View key={sectionIndex} style={styles.legalSection}>
              <Text style={styles.legalSectionTitle}>{section.title}</Text>
              {section.body.map((paragraph, paragraphIndex) => (
                <Text key={paragraphIndex} style={styles.helper}>
                  {paragraph}
                </Text>
              ))}
            </View>
          ))}
        </LegalContent>
      ) : (
        <ErrorState
          title={`${legalDocumentTitles[documentKey]} is being prepared`}
          message="Approved policy text is not available yet. Please contact support if you need account or data information."
        />
      )}
    </ScrollScreen>
  );
}
