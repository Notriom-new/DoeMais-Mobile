import React from 'react';
import { View, Text, StyleSheet, ScrollView, Alert } from 'react-native';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { UserProfile } from '../types/auth';
import { StockMovement } from '../types/inventory';
import { formatDateTimeBR } from '../domain/date';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface ProfileScreenProps {
  user: UserProfile;
  movements: StockMovement[];
  onLogout: () => void;
}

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
};

const RECENT_LIMIT = 10;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ user, movements, onLogout }) => {
  const confirmLogout = () => {
    Alert.alert('Encerrar sessão', 'Deseja realmente sair?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: onLogout },
    ]);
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
        </Card>

        {/* Project Info Bento */}
        <Card style={styles.infoCard}>
          <View style={styles.infoHeader}>
            <MaterialCommunityIcons name="school" size={20} color={colors.primary} />
            <Text style={styles.infoTitle}>Projeto Integrador 8 — UNIVALI</Text>
          </View>
          <Text style={styles.infoDesc}>
            Sistema desenvolvido para o ecossistema comunitário de Itajaí/SC com metodologia TDD
            (Test-Driven Development) e arquitetura modular.
          </Text>
          <View style={styles.tagsRow}>
            {['React Native Expo', 'Jest & RNTL', 'TypeScript Strict'].map((tag) => (
              <View key={tag} style={styles.tagItem}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </Card>

        {/* Recent Movements Audit */}
        <Card style={styles.auditCard}>
          <View style={styles.auditHeader}>
            <MaterialCommunityIcons name="history" size={20} color={colors.onSurface} />
            <Text style={styles.auditTitle}>Histórico de Movimentações</Text>
          </View>

          {movements.length > 0 ? (
            movements.slice(0, RECENT_LIMIT).map((mov) => {
              const isEntry = mov.type === 'ENTRY';
              const detail = mov.beneficiary || (mov.reason ? REASON_LABELS[mov.reason] : '');
              return (
                <View key={mov.id} style={styles.movementItem}>
                  <View style={[styles.movementIconBox, isEntry ? styles.movEntry : styles.movExit]}>
                    <MaterialCommunityIcons
                      name={isEntry ? 'arrow-down-bold' : 'arrow-up-bold'}
                      size={16}
                      color={isEntry ? colors.statusNormalText : colors.tertiary}
                    />
                  </View>
                  <View style={styles.movementInfo}>
                    <Text style={styles.movementItemName}>{mov.itemName}</Text>
                    <Text style={styles.movementDate}>
                      {isEntry ? 'Entrada' : 'Saída'} • {mov.quantity} {mov.unit ?? 'un'}
                      {detail ? ` • ${detail}` : ''}
                    </Text>
                    <Text style={styles.movementDate}>
                      {formatDateTimeBR(mov.timestamp)}
                      {mov.volunteer ? ` • por ${mov.volunteer}` : ''}
                    </Text>
                  </View>
                </View>
              );
            })
          ) : (
            <Text style={styles.emptyMovements}>Nenhuma movimentação registrada ainda.</Text>
          )}
        </Card>

        <Button
          title="Encerrar Sessão"
          variant="outline"
          onPress={confirmLogout}
          icon={<MaterialCommunityIcons name="logout" size={20} color={colors.onSurface} />}
          style={styles.logoutBtn}
        />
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
  emptyMovements: {
    fontSize: 12,
    color: colors.outline,
    paddingVertical: 8,
  },
  logoutBtn: {
    marginTop: spacing.sm,
  },
});
