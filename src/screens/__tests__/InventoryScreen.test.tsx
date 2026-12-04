import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { InventoryScreen } from '../InventoryScreen';
import { DonationItem } from '../../types/inventory';
import { addDaysISO, formatDateBR } from '../../domain/date';

const today = new Date();

const mockInventory: DonationItem[] = [
  {
    id: '1',
    name: 'Arroz Branco Tipo 1 (5kg)',
    category: 'Alimentos',
    quantity: 145,
    unit: 'Unidades',
    expirationDate: addDaysISO(today, 30), // Data segura (> 7 dias)
    location: 'Prateleira A2',
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
  {
    id: '2',
    name: 'Leite Integral UHT (1L)',
    category: 'Alimentos',
    quantity: 8, // Estoque baixo
    unit: 'Unidades',
    expirationDate: addDaysISO(today, 3), // Vencimento próximo (próximos 7 dias)
    location: 'Setor B1',
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
  {
    id: '3',
    name: 'Sabonete Antibacteriano',
    category: 'Higiene',
    quantity: 50,
    unit: 'Unidades',
    isNonPerishable: true,
    location: 'Setor C',
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
  {
    id: '4',
    name: 'Cobertor Térmico Casal',
    category: 'Vestuário',
    quantity: 20,
    unit: 'Unidades',
    isNonPerishable: true,
    location: 'Prateleira D1',
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
];

describe('InventoryScreen Component (TDD)', () => {
  const mockOnNavigateEntry = jest.fn();
  const mockOnNavigateExit = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deve renderizar o dashboard de estoque com cards de métricas e lista de itens', () => {
    const { getByText, getAllByText } = render(
      <InventoryScreen
        items={mockInventory}
        onNavigateEntry={mockOnNavigateEntry}
        onNavigateExit={mockOnNavigateExit}
      />
    );

    expect(getByText('Inventário Central')).toBeTruthy();
    expect(getByText('Total')).toBeTruthy();
    expect(getByText('Baixo')).toBeTruthy();
    expect(getAllByText('Vencendo').length).toBeGreaterThan(0);
    expect(getByText('Arroz Branco Tipo 1 (5kg)')).toBeTruthy();
    expect(getByText('Sabonete Antibacteriano')).toBeTruthy();
    expect(getByText('Cobertor Térmico Casal')).toBeTruthy();
    expect(getAllByText(/Alimentos/).length).toBeGreaterThan(0);
  });

  it('deve filtrar os itens exibidos ao selecionar uma categoria', () => {
    const { getByTestId, queryByText, getByText } = render(
      <InventoryScreen
        items={mockInventory}
        onNavigateEntry={mockOnNavigateEntry}
        onNavigateExit={mockOnNavigateExit}
      />
    );

    // Clica no chip de Higiene
    const hygieneChip = getByTestId('chip-higiene');
    fireEvent.press(hygieneChip);

    // Deve exibir o sabonete, mas esconder o arroz e o cobertor
    expect(getByText('Sabonete Antibacteriano')).toBeTruthy();
    expect(queryByText('Arroz Branco Tipo 1 (5kg)')).toBeNull();
    expect(queryByText('Cobertor Térmico Casal')).toBeNull();
  });

  it('deve filtrar os itens a partir do campo de busca textual', () => {
    const { getByPlaceholderText, queryByText, getByText } = render(
      <InventoryScreen
        items={mockInventory}
        onNavigateEntry={mockOnNavigateEntry}
        onNavigateExit={mockOnNavigateExit}
      />
    );

    const searchInput = getByPlaceholderText('Buscar por nome, local ou origem...');
    fireEvent.changeText(searchInput, 'Cobertor');

    expect(getByText('Cobertor Térmico Casal')).toBeTruthy();
    expect(queryByText('Arroz Branco Tipo 1 (5kg)')).toBeNull();
    expect(queryByText('Sabonete Antibacteriano')).toBeNull();
  });

  it('deve sinalizar status de estoque baixo e vencimento próximo nos cards', () => {
    const { getByText, getAllByText } = render(
      <InventoryScreen
        items={mockInventory}
        onNavigateEntry={mockOnNavigateEntry}
        onNavigateExit={mockOnNavigateExit}
      />
    );

    // O leite tem 8 unidades e vence em poucos dias -> Deve indicar alerta
    // ("Vencendo" aparece no título da métrica E no badge do card do leite)
    expect(getAllByText('Vencendo').length).toBe(2);
    expect(getByText('Leite Integral UHT (1L)')).toBeTruthy();
  });

  it('deve contabilizar as métricas do dashboard', () => {
    const { getByTestId } = render(<InventoryScreen items={mockInventory} />);

    expect(getByTestId('metric-total')).toHaveTextContent('223');
    expect(getByTestId('metric-low')).toHaveTextContent('1');
    expect(getByTestId('metric-expiring')).toHaveTextContent('1');
  });

  it('deve filtrar corretamente a categoria Vestuário (regressão: acento quebrava o filtro)', () => {
    const { getByTestId, getByText, queryByText } = render(
      <InventoryScreen items={mockInventory} />
    );

    fireEvent.press(getByTestId('chip-vestuario'));

    expect(getByText('Cobertor Térmico Casal')).toBeTruthy();
    expect(queryByText('Sabonete Antibacteriano')).toBeNull();
    expect(getByText('1 exibidos')).toBeTruthy();
  });

  it('deve buscar ignorando acentos e maiúsculas', () => {
    const { getByPlaceholderText, getByText, queryByText } = render(
      <InventoryScreen items={mockInventory} />
    );

    fireEvent.changeText(getByPlaceholderText('Buscar por nome, local ou origem...'), 'TERMICO');

    expect(getByText('Cobertor Térmico Casal')).toBeTruthy();
    expect(queryByText('Arroz Branco Tipo 1 (5kg)')).toBeNull();
  });

  it('deve exibir a validade no formato DD/MM/AAAA', () => {
    const { getByText } = render(<InventoryScreen items={mockInventory} />);
    expect(getByText(formatDateBR(addDaysISO(today, 30)))).toBeTruthy();
  });

  it('deve alternar a ordenação entre validade, nome e quantidade', () => {
    const { getByTestId } = render(<InventoryScreen items={mockInventory} />);

    expect(getByTestId('sort-button')).toHaveTextContent('Validade');
    fireEvent.press(getByTestId('sort-button'));
    expect(getByTestId('sort-button')).toHaveTextContent('Nome');
    fireEvent.press(getByTestId('sort-button'));
    expect(getByTestId('sort-button')).toHaveTextContent('Quantidade');
  });

  it('deve marcar itens vencidos e sem estoque', () => {
    const items: DonationItem[] = [
      { ...mockInventory[0], id: 'v', name: 'Iogurte', expirationDate: addDaysISO(today, -2) },
      { ...mockInventory[2], id: 'z', name: 'Shampoo', quantity: 0 },
    ];
    const { getByText } = render(<InventoryScreen items={items} />);

    expect(getByText('Vencido')).toBeTruthy();
    expect(getByText('Sem estoque')).toBeTruthy();
  });
});
