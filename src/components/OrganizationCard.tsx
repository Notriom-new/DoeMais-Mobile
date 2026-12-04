import React, { useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';
import { Organization } from '../types/auth';
import { maskCep, maskCnpj, maskPhoneBR } from '../domain/organization';
import { Card } from './Card';

export interface OrganizationCardProps {
  organization: Organization | null;
  /** Coordenação: pode gerar um novo código de convite. */
  canManage: boolean;
  onRegenerateInvite?: () => Promise<void>;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const Row: React.FC<{ icon: IconName; text?: string }> = ({ icon, text }) =>
  text ? (
    <View style={styles.row}>
      <MaterialCommunityIcons name={icon} size={16} color={colors.onSurfaceVariant} />
      <Text style={styles.rowText}>{text}</Text>
    </View>
  ) : null;

/** Dados da ONG e código de convite para novos voluntários. */
export const OrganizationCard: React.FC<OrganizationCardProps> = ({
  organization: org,
  canManage,
  onRegenerateInvite,
}) => {
  const [busy, setBusy] = useState(false);

  if (!org) {
    return (
      <Card style={styles.card}>
        <ActivityIndicator color={colors.primary} />
      </Card>
    );
  }

  const shareInvite = () =>
    Share.share({
      message:
        `Você foi convidado(a) para a equipe da ${org.name} no DoeMais!\n` +
        `Instale o app, toque em "Cadastrar" e use o código de convite: ${org.inviteCode}`,
    }).catch(() => undefined);

  const regenerate = async () => {
    if (!onRegenerateInvite) return;
    setBusy(true);
    try {
      await onRegenerateInvite();
    } finally {
      setBusy(false);
    }
  };

  const place = [org.city, org.state].filter(Boolean).join('/');
  const address = [org.address, place, org.cep ? `CEP ${maskCep(org.cep)}` : undefined]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card style={styles.card} testID="org-card">
      <View style={styles.header}>
        <MaterialCommunityIcons name="domain" size={20} color={colors.primary} />
        <Text style={styles.title} numberOfLines={2}>
          {org.name}
        </Text>
        {org.cnpj && (
          <View style={[styles.status, org.verified ? styles.verified : styles.pending]}>
            <MaterialCommunityIcons
              name={org.verified ? 'check-decagram' : 'clock-outline'}
              size={12}
              color={org.verified ? colors.statusNormalText : colors.tertiary}
            />
            <Text style={[styles.statusText, { color: org.verified ? colors.statusNormalText : colors.tertiary }]}>
              {org.verified ? 'Verificada' : 'Em verificação'}
            </Text>
          </View>
        )}
      </View>

      {org.legalName && org.legalName !== org.name && <Text style={styles.legal}>{org.legalName}</Text>}
      <Row icon="card-account-details-outline" text={org.cnpj ? `CNPJ ${maskCnpj(org.cnpj)}` : undefined} />
      <Row icon="phone-outline" text={org.phone ? maskPhoneBR(org.phone) : undefined} />
      <Row icon="email-outline" text={org.email} />
      <Row icon="map-marker-outline" text={address || undefined} />

      {org.inviteCode && (
        <View style={styles.inviteBox}>
          <View style={styles.inviteText}>
            <Text style={styles.inviteLabel}>Código de convite para voluntários</Text>
            <Text style={styles.inviteCode} selectable testID="org-invite-code">
              {org.inviteCode}
            </Text>
          </View>
          <TouchableOpacity
            onPress={shareInvite}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Compartilhar código de convite"
            testID="org-invite-share"
          >
            <MaterialCommunityIcons name="share-variant" size={22} color={colors.primary} />
          </TouchableOpacity>
          {canManage && onRegenerateInvite && (
            <TouchableOpacity
              onPress={regenerate}
              disabled={busy}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Gerar novo código de convite"
              testID="org-invite-regenerate"
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <MaterialCommunityIcons name="refresh" size={22} color={colors.primary} />
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  verified: {
    backgroundColor: colors.statusNormalBg,
  },
  pending: {
    backgroundColor: colors.statusLowBg,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  legal: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    marginLeft: 26,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  rowText: {
    flex: 1,
    fontSize: 13,
    color: colors.onSurface,
  },
  inviteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    padding: spacing.sm,
    paddingLeft: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryContainer,
  },
  inviteText: {
    flex: 1,
  },
  inviteLabel: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  inviteCode: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 4,
    color: colors.primary,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
