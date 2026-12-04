import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { AddDonationScreen } from '../AddDonationScreen';

describe('AddDonationScreen Component (TDD)', () => {
  const mockOnAddDonation = jest.fn();
  const mockOnCancel = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deve renderizar campos de Nome, Categoria, Quantidade e Data de Validade', () => {
    const { getByText, getByPlaceholderText } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    expect(getByText('Nova Entrada de Doação')).toBeTruthy();
    expect(getByText('Nome do Item')).toBeTruthy();
    expect(getByPlaceholderText(/Arroz Agulhinha/i)).toBeTruthy();
    expect(getByText('Alimentos')).toBeTruthy();
    expect(getByText('Higiene')).toBeTruthy();
    expect(getByText('Vestuário')).toBeTruthy();
    expect(getByText('Quantidade Recebida')).toBeTruthy();
    expect(getByText('Data de Validade')).toBeTruthy();
    expect(getByText('Confirmar Entrada')).toBeTruthy();
  });

  it('deve exibir erro caso o nome do item não seja preenchido', () => {
    const { getByText } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    const submitBtn = getByText('Confirmar Entrada');
    fireEvent.press(submitBtn);

    expect(getByText('Informe o nome do item doado.')).toBeTruthy();
    expect(mockOnAddDonation).not.toHaveBeenCalled();
  });

  it('deve permitir cadastrar item com Nome, Categoria, Quantidade e Validade', async () => {
    const { getByText, getByPlaceholderText } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    const nameInput = getByPlaceholderText(/Arroz Agulhinha/i);
    fireEvent.changeText(nameInput, 'Feijão Preto Tipo 1 (1kg)');

    // Seleciona Categoria Vestuário
    const vestuarioBtn = getByText('Vestuário');
    fireEvent.press(vestuarioBtn);

    // Data digitada só com números recebe a máscara DD/MM/AAAA
    fireEvent.changeText(getByPlaceholderText('DD/MM/AAAA'), '31122099');

    const submitBtn = getByText('Confirmar Entrada');
    fireEvent.press(submitBtn);

    await waitFor(() => {
      expect(mockOnAddDonation).toHaveBeenCalledTimes(1);
      expect(mockOnAddDonation).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Feijão Preto Tipo 1 (1kg)',
          category: 'Vestuário',
          quantity: 1,
          unit: 'Unidades',
          expirationDate: '2099-12-31',
        })
      );
    });
  });

  it('deve exigir validade, a menos que o item seja não perecível', () => {
    const { getByText, getByPlaceholderText, getByTestId } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    fireEvent.changeText(getByPlaceholderText(/Arroz Agulhinha/i), 'Sabonete');
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(getByText(/Informe a validade/)).toBeTruthy();
    expect(mockOnAddDonation).not.toHaveBeenCalled();

    fireEvent.press(getByTestId('non-perishable-toggle'));
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(mockOnAddDonation).toHaveBeenCalledWith(
      expect.objectContaining({ isNonPerishable: true, expirationDate: undefined })
    );
  });

  it('deve rejeitar datas inválidas e itens já vencidos', () => {
    const { getByText, getByPlaceholderText, queryByText } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    fireEvent.changeText(getByPlaceholderText(/Arroz Agulhinha/i), 'Leite');
    fireEvent.changeText(getByPlaceholderText('DD/MM/AAAA'), '31022099');
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(getByText('Data inválida. Use o formato DD/MM/AAAA.')).toBeTruthy();

    fireEvent.changeText(getByPlaceholderText('DD/MM/AAAA'), '01012000');
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(queryByText(/Item já vencido/)).toBeTruthy();
    expect(mockOnAddDonation).not.toHaveBeenCalled();
  });

  it('deve permitir escolher a unidade e informar origem e local', () => {
    const { getByText, getByPlaceholderText, getByTestId } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    fireEvent.changeText(getByPlaceholderText(/Arroz Agulhinha/i), 'Feijão');
    fireEvent.press(getByTestId('unit-Kg'));
    fireEvent.press(getByTestId('non-perishable-toggle'));
    fireEvent.changeText(getByPlaceholderText(/Campanha do Agasalho/), 'Paróquia São José');
    fireEvent.changeText(getByPlaceholderText('Ex.: Prateleira A2'), 'Prateleira B3');
    fireEvent.press(getByText('Confirmar Entrada'));

    expect(mockOnAddDonation).toHaveBeenCalledWith(
      expect.objectContaining({
        unit: 'Kg',
        source: 'Paróquia São José',
        location: 'Prateleira B3',
      })
    );
  });

  it('deve permitir apagar e redigitar a quantidade, validando valor vazio', () => {
    const { getByText, getByPlaceholderText, getByTestId } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    fireEvent.changeText(getByPlaceholderText(/Arroz Agulhinha/i), 'Feijão');
    fireEvent.press(getByTestId('non-perishable-toggle'));
    fireEvent.changeText(getByTestId('qty-input'), '');
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(getByText('Informe uma quantidade maior que zero.')).toBeTruthy();

    fireEvent.changeText(getByTestId('qty-input'), '25');
    fireEvent.press(getByText('Confirmar Entrada'));
    expect(mockOnAddDonation).toHaveBeenCalledWith(expect.objectContaining({ quantity: 25 }));
  });

  it('deve permitir incrementar e decrementar a quantidade recebida', () => {
    const { getByTestId, getByDisplayValue } = render(
      <AddDonationScreen onAddDonation={mockOnAddDonation} onCancel={mockOnCancel} />
    );

    const btnPlus = getByTestId('qty-plus-btn');
    const btnMinus = getByTestId('qty-minus-btn');

    // Valor inicial é 1 (um padrão alto era confirmado sem querer)
    expect(getByDisplayValue('1')).toBeTruthy();

    fireEvent.press(btnPlus);
    expect(getByDisplayValue('2')).toBeTruthy();

    fireEvent.press(btnMinus);
    expect(getByDisplayValue('1')).toBeTruthy();

    // não desce abaixo de 1
    fireEvent.press(btnMinus);
    expect(getByDisplayValue('1')).toBeTruthy();
  });

  it('dois toques rápidos em salvar registram a entrada uma única vez', async () => {
    let finish: () => void = () => undefined;
    const slowAdd = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { getByPlaceholderText, getByText } = render(
      <AddDonationScreen onAddDonation={slowAdd} onCancel={mockOnCancel} />
    );
    fireEvent.changeText(getByPlaceholderText(/Arroz Agulhinha/i), 'Feijão');
    fireEvent.changeText(getByPlaceholderText('DD/MM/AAAA'), '31122099');

    const save = getByText('Confirmar Entrada');
    fireEvent.press(save);
    fireEvent.press(save);
    expect(slowAdd).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });
});
