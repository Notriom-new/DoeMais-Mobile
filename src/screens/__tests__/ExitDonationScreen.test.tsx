import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { ExitDonationScreen } from '../ExitDonationScreen';
import { DonationItem } from '../../types/inventory';

const mockItems: DonationItem[] = [
  {
    id: 'item-2',
    name: 'Arroz Branco 5kg',
    category: 'Alimentos',
    quantity: 50,
    unit: 'Unidades',
    isNonPerishable: true,
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
  {
    id: 'item-1',
    name: 'Leite Integral UHT (1L)',
    category: 'Alimentos',
    quantity: 18,
    unit: 'Fardos',
    expirationDate: '2099-11-15',
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
  {
    id: 'item-zero',
    name: 'Fralda G (esgotada)',
    category: 'Higiene',
    quantity: 0,
    unit: 'Unidades',
    isNonPerishable: true,
    createdAt: '2026-10-01',
    updatedAt: '2026-10-01',
  },
];

describe('ExitDonationScreen Component (TDD)', () => {
  const mockOnConfirmExit = jest.fn();
  const mockOnCancel = jest.fn();

  const renderScreen = (items = mockItems) =>
    render(
      <ExitDonationScreen items={items} onConfirmExit={mockOnConfirmExit} onCancel={mockOnCancel} />
    );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deve renderizar a tela de saída com o item selecionado e o saldo disponível', () => {
    const { getByText, getAllByText } = renderScreen();

    expect(getByText('Registrar Saída / Distribuição')).toBeTruthy();
    expect(getByText('Selecionar Item do Estoque')).toBeTruthy();
    expect(getAllByText('Leite Integral UHT (1L)').length).toBeGreaterThan(0);
    expect(getByText('18 Fardos')).toBeTruthy();
    expect(getByText('Confirmar Distribuição')).toBeTruthy();
  });

  it('deve pré-selecionar o item que vence primeiro (FIFO) mesmo fora de ordem na lista', () => {
    const { getByText } = renderScreen();
    // O leite tem validade; o arroz não. Leite deve vir primeiro.
    expect(getByText('18 Fardos')).toBeTruthy();
  });

  it('não deve oferecer itens sem saldo para saída', () => {
    const { queryByText } = renderScreen();
    expect(queryByText('Fralda G (esgotada)')).toBeNull();
  });

  it('deve permitir incrementar e decrementar a quantidade de saída', () => {
    const { getByTestId } = renderScreen();
    const qty = () => getByTestId('exit-qty-value');

    expect(qty()).toHaveProp('value', '1');
    fireEvent.press(getByTestId('exit-plus-btn'));
    expect(qty()).toHaveProp('value', '2');
    fireEvent.press(getByTestId('exit-minus-btn'));
    expect(qty()).toHaveProp('value', '1');
  });

  it('deve impedir que a quantidade de saída ultrapasse o saldo disponível em estoque', () => {
    const { getByText, getByTestId } = renderScreen();

    fireEvent.press(getByText('Tudo'));
    expect(getByTestId('exit-qty-value')).toHaveProp('value', '18');

    fireEvent.press(getByTestId('exit-plus-btn'));
    expect(getByTestId('exit-qty-value')).toHaveProp('value', '18');
  });

  it('permite digitar a quantidade, limitada ao saldo', async () => {
    const { getByTestId, getByText, getByPlaceholderText } = renderScreen();
    const qty = getByTestId('exit-qty-value');

    fireEvent.changeText(qty, '7');
    expect(getByTestId('exit-qty-value')).toHaveProp('value', '7');

    fireEvent.changeText(qty, '999');
    expect(getByTestId('exit-qty-value')).toHaveProp('value', '18');

    fireEvent.changeText(qty, '');
    fireEvent.changeText(getByPlaceholderText(/Nome, família ou instituição/), 'Família Souza');
    fireEvent.press(getByText('Confirmar Distribuição'));
    expect(getByText('Informe a quantidade para baixa.')).toBeTruthy();
    expect(mockOnConfirmExit).not.toHaveBeenCalled();

    fireEvent.changeText(qty, '3');
    fireEvent.press(getByText('Confirmar Distribuição'));
    await waitFor(() =>
      expect(mockOnConfirmExit).toHaveBeenCalledWith(expect.objectContaining({ quantity: 3 }))
    );
  });

  it('dois toques rápidos em confirmar registram a saída uma única vez', async () => {
    let finish: () => void = () => undefined;
    mockOnConfirmExit.mockImplementationOnce(() => new Promise<void>((r) => (finish = r)));
    const { getByText, getByPlaceholderText } = renderScreen();
    fireEvent.changeText(getByPlaceholderText(/Nome, família ou instituição/), 'Família Souza');

    const confirmBtn = getByText('Confirmar Distribuição');
    fireEvent.press(confirmBtn);
    fireEvent.press(confirmBtn);
    await waitFor(() => expect(mockOnConfirmExit).toHaveBeenCalledTimes(1));
    finish();
    await waitFor(() => expect(mockOnConfirmExit).toHaveBeenCalledTimes(1));
  });

  it('deve exigir o beneficiário para distribuições (exceto descarte)', () => {
    const { getByText } = renderScreen();

    fireEvent.press(getByText('Confirmar Distribuição'));

    expect(getByText(/Informe quem recebeu a doação/)).toBeTruthy();
    expect(mockOnConfirmExit).not.toHaveBeenCalled();
  });

  it('deve permitir descarte sem beneficiário', async () => {
    const { getByText } = renderScreen();

    fireEvent.press(getByText('Descarte / Item Danificado'));
    fireEvent.press(getByText('Confirmar Distribuição'));

    // Sem FeedbackProvider a confirmação é aceita automaticamente (fluxo assíncrono).
    await waitFor(() =>
      expect(mockOnConfirmExit).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'descarte', beneficiary: undefined })
      )
    );
  });

  it('deve submeter a saída com sucesso chamando onConfirmExit', async () => {
    const { getByText, getByPlaceholderText } = renderScreen();

    fireEvent.changeText(getByPlaceholderText(/Nome, família ou instituição/), 'Família Souza');
    fireEvent.press(getByText('Confirmar Distribuição'));

    await waitFor(() => {
      expect(mockOnConfirmExit).toHaveBeenCalledTimes(1);
      expect(mockOnConfirmExit).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item-1',
          quantity: 1,
          reason: 'direta',
          beneficiary: 'Família Souza',
        })
      );
    });
  });

  it('deve informar quando não há itens com saldo', () => {
    const { getByText } = renderScreen([mockItems[2]]);
    expect(getByText('Nenhum item com saldo disponível no estoque.')).toBeTruthy();
  });
});
