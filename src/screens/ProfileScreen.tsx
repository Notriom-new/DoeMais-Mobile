import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch } from 'react-native';
import { OrganizationCard } from '../components/OrganizationCard';
import { DeleteAccountDialog } from '../components/DeleteAccountDialog';
import { Organization } from '../types/auth';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { UserProfile } from '../types/auth';
import { StockMovement } from '../types/inventory';
import { formatDateTimeBR } from '../domain/date';
import { useFeedback } from '../context/FeedbackContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface ProfileScreenProps {
  user: UserProfile;
  movements: StockMovement[];
  onLogout: () => void;
  /** Onde os dados ficam: só no aparelho ou sincronizados com o servidor. */
  syncMode?: 'local' | 'supabase';
  canUndo?: (movement: StockMovement) => boolean;
  onUndo?: (movement: StockMovement) => void;
  /** Dados da ONG (null enquanto carrega; ausente = não exibir). */
  organization?: Organization | null;
  onRegenerateInvite?: () => Promise<void>;
  /** Desbloqueio por biometria (só aparece se o aparelho suportar). */
  biometric?: { enabled: boolean; onChange: (enabled: boolean) => void };
  /** Exclusão de conta (pede a senha). Rejeita com Error amigável se falhar. */
  onDeleteAccount?: (password: string) => Promise<void>;
}

/** A janela de "Desfazer" vence com o tempo: re-renderiza periodicamente. */
const UNDO_REFRESH_MS = 30_000;

const ROLE_LABELS: Record<UserProfile['role'], string> = {
  ADMIN: 'Administrador',
  COORDINATOR: 'Coordenador de Estoque',
  VOLUNTEER: 'Voluntário Operacional',
};

const REASON_LABELS: Record<NonNullable<StockMovement['reason']>, string> = {
  direta: 'Família',
  cesta: 'Cesta emergencial',
  repasse: 'Repasse',
  descarte: 'Descarte',
  doacao_recebida: 'Doação recebida',
  estorno: 'Estorno (desfeito)',
};

const RECENT_LIMIT = 15;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  movements,
  onLogout,
  syncMode = 'local',
  canUndo,
  onUndo,
  organization,
  onRegenerateInvite,
  biometric,
  onDeleteAccount,
}) => {
  const { confirm } = useFeedback();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), UNDO_REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const confirmLogout = async () => {
    const ok = await confirm({
      title: 'Encerrar sessão?',
      message: 'Você precisará entrar novamente com e-mail e senha.',
      confirmLabel: 'Sair',
      destructive: true,
    });
    if (ok) onLogout();
  };

  return (
    <View style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <Card style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <MaterialCommunityIcons name="account" size={40} color={colors.primary} />
          </View>
          <Text style={styles.userName}>{user.name}</Text>
          <Text style={styles.userRole}>{ROLE_LABELS[user.role]}</Text>
          <Text style={styles.userRole}>{user.email}</Text>

          <View style={styles.ongBadge}>
            <MaterialCommunityIcons name="domain" size={16} color={colors.primary} />
            <Text style={styles.ongBadgeText}>{user.ongName}</Text>
          </View>

          <View style={styles.syncRow}>
            <MaterialCommunityIcons
              name={syncMode === 'supabase' ? 'cloud-check-outline' : 'cellphone'}
              size={16}
              color={colors.onSurfaceVariant}
            />
            <Text style={styles.syncText}>
              {syncMode === 'supabase'
                ? 'Sincronizado com a equipe da ONG'
                : 'Modo offline: dados salvos só neste aparelho'}
            </Text>
          </View>

          {biometric && (
            <View style={styles.bioRow}>
              <MaterialCommunityIcons name="fingerprint" size={22} color={colors.primary} />
              <View style={styles.bioText}>
                <Text style={styles.bioTitle}>Desbloquear com biometria</Text>
                <Text style={styles.bioDesc}>Pede digital ou rosto ao abrir o app.</Text>
              </View>
              <Switch
                value={biometric.enabled}
                onValueChange={biometric.onChange}
                trackColor={{ true: colors.primaryContainer, false: colors.surfaceContainerHigh }}
                thumbColor={colors.surfaceContainerLowest}
                accessibilityLabel="Desbloquear com biometria"
                testID="biometric-switch"
              />
            </View>
          )}
        </Card>

        {organization !== undefined && (
          <OrganizationCard
            organization={organization}
            canManage={user.role !== 'VOLUNTEER'}
            onRegenerateInvite={onRegenerateInvite}
          />
        )}

        {/* Recent Movements Audit */}
        <Card style={styles.auditCard}>
          <View style={styles.auditHeader}>
            <MaterialCommunityIcons name="history" size={20} color={colors.onSurface} />
            <Text style={styles.auditTitle}>Histórico de Movimentações</Text>
          </View>

          {movements.length > 0 ? (
            movements.slice(0, RECENT_LIMIT).map((mov) => {
              const isEntry = mov.type === 'ENTRY';
              const isReversal = mov.reason === 'estorno';
              const detail =
                (isReversal ? REASON_LABELS.estorno : mov.beneficiary) ||
                (mov.reason ? REASON_LABELS[mov.reason] : '');
              const undoable = Boolean(onUndo && canUndo?.(mov));
              return (
                <View
                  key={mov.id}
                  style={[styles.movementItem, mov.revertedAt ? styles.movementReverted : null]}
                  testID={`movement-${mov.id}`}
                >
                  <View style={[styles.movementIconBox, isEntry ? styles.movEntry : styles.movExit]}>
                    <MaterialCommunityIcons
                      name={isReversal ? 'undo-variant' : isEntry ? 'arrow-down-bold' : 'arrow-up-bold'}
                      size={16}
                      color={isEntry ? colors.statusNormalText : colors.tertiary}
                    />
                  </View>
                  <View style={styles.movementInfo}>
                    <Text
                      style={[styles.movementItemName, mov.revertedAt ? styles.strike : null]}
                    >
                      {mov.itemName}
                    </Text>
                    <Text style={styles.movementDate}>
                      {isEntry ? 'Entrada' : 'Saída'} • {mov.quantity} {mov.unit ?? 'un'}
                      {detail ? ` • ${detail}` : ''}
                    </Text>
                    <Text style={styles.movementDate}>
                      {formatDateTimeBR(mov.timestamp)}
                      {mov.volunteer ? ` • por ${mov.volunteer}` : ''}
                    </Text>
                  </View>
                  {mov.revertedAt ? (
                    <View style={styles.revertedTag}>
                      <Text style={styles.revertedTagText}>Desfeita</Text>
                    </View>
                  ) : undoable ? (
                    <TouchableOpacity
                      onPress={() => onUndo!(mov)}
                      style={styles.undoBtn}
                      testID={`undo-${mov.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Desfazer ${isEntry ? 'entrada' : 'saída'} de ${mov.itemName}`}
                    >
                      <MaterialCommunityIcons name="undo" size={16} color={colors.primary} />
                      <Text style={styles.undoText}>Desfazer</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })
          ) : (
            <Text style={styles.emptyMovements}>Nenhuma movimentação registrada ainda.</Text>
          )}
        </Card>

        {/* Project Info */}
        <Card style={styles.infoCard}>
          <View style={styles.infoHeader}>
            <MaterialCommunityIcons name="school" size={20} color={colors.primary} />
            <Text style={styles.infoTitle}>Projeto Integrador 8 — UNIVALI</Text>
          </View>
          <Text style={styles.infoDesc}>
            Sistema desenvolvido para o ecossistema comunitário de Itajaí/SC com metodologia TDD
            (Test-Driven Development) e arquitetura modular.
          </Text>
        </Card>

        <Button
          title="Encerrar Sessão"
          variant="outline"
          onPress={confirmLogout}
          icon={<MaterialCommunityIcons name="logout" size={20} color={colors.onSurface} />}
          style={styles.logoutBtn}
          testID="logout-btn"
        />

        {onDeleteAccount && (
          <>
            <TouchableOpacity
              onPress={() => setDeleteOpen(true)}
              style={styles.deleteAccountBtn}
              accessibilityRole="button"
              testID="delete-account-btn"
            >
              <Text style={styles.deleteAccountText}>Excluir minha conta</Text>
            </TouchableOpacity>
            <DeleteAccountDialog
              visible={deleteOpen}
              ongName={user.ongName}
              onConfirm={onDeleteAccount}
              onCancel={() => setDeleteOpen(false)}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingVertical: spacing.md,
    paddingBottom: 40,
  },
  profileCard: {
    alignItems: 'center',
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  userRole: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  ongBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    marginTop: spacing.md,
  },
  ongBadgeText: {
    fontSize: 12,
    color: colors.onSurface,
    fontWeight: '600',
    marginLeft: 6,
  },
  infoCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
    marginLeft: 6,
  },
  infoDesc: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.sm,
  },
  tagItem: {
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.default,
  },
  tagText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
  },
  auditCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  auditHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  auditTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
    marginLeft: 6,
  },
  movementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceContainerHigh,
  },
  movementIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  movEntry: {
    backgroundColor: colors.statusNormalBg,
  },
  movExit: {
    backgroundColor: colors.statusLowBg,
  },
  movementInfo: {
    flex: 1,
  },
  movementItemName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  movementDate: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  syncText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  movementReverted: {
    opacity: 0.6,
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  revertedTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerHigh,
  },
  revertedTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  undoText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  emptyMovements: {
    fontSize: 12,
    color: colors.outline,
    paddingVertical: 8,
  },
  deleteAccountBtn: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  deleteAccountText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.error,
    textDecorationLine: 'underline',
  },
  logoutBtn: {
    marginTop: spacing.sm,
  },
  bioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 10,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainerHigh,
  },
  bioText: {
    flex: 1,
  },
  bioTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  bioDesc: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
});
