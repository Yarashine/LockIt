import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-wallets';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { clusterApiUrl, Connection, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { Program, AnchorProvider, setProvider } from '@coral-xyz/anchor';
import type { Idl } from '@coral-xyz/anchor';
import * as anchor from '@coral-xyz/anchor';
import IDL from './lockit.json';

// Импортируем стили для кошелька
import '@solana/wallet-adapter-react-ui/styles.css';

// ID вашей программы
const PROGRAM_ID = new PublicKey("CB81GRLWi7AjR6KDFawvbzfH3xQkCQh5YZznA7XzS7q6");

// Типы для данных
interface VaultData {
  owner: PublicKey;
  balance: number;
  unlockTime: number;
  bump: number;
}

const App: React.FC = () => {
  const network = WalletAdapterNetwork.Devnet;
  const endpoint = useMemo(() => clusterApiUrl(network), [network]);
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: '#f8f9fa',
      backgroundImage: 'linear-gradient(135deg, #f5f7fa 0%, #e4edf5 100%)'
    }}>
      <ConnectionProvider endpoint={endpoint}>
        <WalletProvider wallets={wallets} autoConnect>
          <WalletModalProvider>
            <LockItApp />
          </WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </div>
  );
};

const LockItApp: React.FC = () => {
  const [vault, setVault] = useState<VaultData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [program, setProgram] = useState<Program | null>(null);
  const [connection] = useState<Connection>(new Connection(clusterApiUrl('devnet')));
  const { connected, publicKey, disconnect } = useWallet();
  const [checkingVault, setCheckingVault] = useState<boolean>(false);

  // Автоматическая инициализация программы при подключении кошелька
  useEffect(() => {
    const initProgram = async () => {
      if (connected && publicKey) {
        try {
          setMessage('Инициализация программы...');
          const { solana } = window as any;
          if (!solana) {
            setMessage('Установите Phantom Wallet');
            return;
          }

          const provider = new AnchorProvider(connection, solana, {});
          setProvider(provider);
          
          const program = new Program(IDL as Idl, provider);
          setProgram(program);
          setMessage('Программа инициализирована');

          // Автоматически загружаем данные ячейки после инициализации
          await fetchVaultData(program, publicKey);
        } catch (error) {
          console.error('Ошибка инициализации:', error);
          setMessage('Ошибка инициализации программы');
        }
      } else {
        setProgram(null);
        setVault(null);
        setCheckingVault(false);
      }
    };

    initProgram();
  }, [connected, publicKey, connection]);

  // Получить PDA для vault
  const getVaultPDA = useCallback(async (owner: PublicKey) => {
    const [vaultPDA, bump] = await PublicKey.findProgramAddressSync(
      [Buffer.from('vault'), owner.toBuffer()],
      PROGRAM_ID
    );
    return { vaultPDA, bump };
  }, []);

  // Функция для получения данных ячейки
  const fetchVaultData = useCallback(async (programInstance?: Program, userPublicKey?: PublicKey) => {
    const targetProgram = programInstance || program;
    const targetPublicKey = userPublicKey || publicKey;
    
    if (!targetProgram || !targetPublicKey) {
      setCheckingVault(false);
      return;
    }

    try {
      setCheckingVault(true);
      const { vaultPDA } = await getVaultPDA(targetPublicKey);
      const vaultAccount = await (targetProgram.account as any).vault.fetchNullable(vaultPDA);
      
      if (vaultAccount) {
        setVault({
          owner: vaultAccount.owner,
          balance: Number(vaultAccount.balance) / 1000000000, // Конвертируем в SOL
          unlockTime: Number(vaultAccount.unlockTime),
          bump: vaultAccount.bump
        });
        setMessage('Ячейка найдена');
      } else {
        setVault(null);
        setMessage('Ячейка не найдена. Вы можете создать новую.');
      }
    } catch (error) {
      console.error('Ошибка получения данных ячейки:', error);
      setVault(null);
      setMessage('Ошибка при проверке ячейки');
    } finally {
      setCheckingVault(false);
    }
  }, [program, publicKey, getVaultPDA]);

  // Обработка смены кошелька
  useEffect(() => {
    if (connected && publicKey && program) {
      // При смене кошелька перезагружаем данные
      fetchVaultData();
    }
  }, [publicKey, connected, program, fetchVaultData]);

  // Создание ячейки - ЛОКАЛЬНОЕ ОБНОВЛЕНИЕ
  const createVault = async () => {
    if (!program || !publicKey) {
      setMessage('Сначала подключите кошелек');
      return;
    }

    setLoading(true);
    setMessage('Создание ячейки...');

    try {
      const { vaultPDA, bump } = await getVaultPDA(publicKey);
      const unlockDays = new anchor.BN(1);

      const tx = await program.methods
        .createVault(unlockDays)
        .accounts({
          vault: vaultPDA,
          user: publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      // ТРАНЗАКЦИЯ УСПЕШНА - СРАЗУ СОЗДАЕМ ЯЧЕЙКУ ЛОКАЛЬНО
      const unlockTime = Math.floor(Date.now() / 1000) + (24 * 60 * 60); // Текущее время + 1 день
      
      setVault({
        owner: publicKey,
        balance: 0,
        unlockTime: unlockTime,
        bump: bump
      });

      setMessage(`Ячейка создана! Транзакция: ${tx}`);
      
    } catch (error: any) {
      console.error('Ошибка создания ячейки:', error);
      if (error.logs) {
        console.log('Transaction logs:', error.logs);
      } else if (error.message) {
        console.log('Error message:', error.message);
      }
      if (error.getLogs) {
        const logs = error.getLogs();
        console.log('Logs from getLogs():', logs);
      }
      setMessage(`Ошибка: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let subscriptionId: number | null = null;

    const subscribeToVaultChanges = async () => {
      if (!program || !publicKey) return;

      try {
        const { vaultPDA } = await getVaultPDA(publicKey);
        
        // Подписываемся на изменения аккаунта
        subscriptionId = program.provider.connection.onAccountChange(
          vaultPDA,
          (accountInfo) => {
            console.log('Аккаунт изменился:', accountInfo);
            // При изменении аккаунта обновляем данные
            fetchVaultData();
          },
          'confirmed' // Слушаем подтвержденные изменения
        );
      } catch (error) {
        console.error('Ошибка подписки на изменения:', error);
      }
    };

    subscribeToVaultChanges();

    // Очистка подписки при размонтировании
    return () => {
      if (subscriptionId !== null) {
        program?.provider.connection.removeAccountChangeListener(subscriptionId);
      }
    };
  }, [program, publicKey, getVaultPDA, fetchVaultData]);

  // Пополнение ячейки - ЛОКАЛЬНОЕ ОБНОВЛЕНИЕ
  const deposit = async () => {
    if (!program || !publicKey) {
      setMessage('Сначала подключите кошелек');
      return;
    }

    setLoading(true);
    setMessage('Пополнение ячейки...');

    try {
      const { vaultPDA } = await getVaultPDA(publicKey);
      const amount = new anchor.BN(1000000000); // 1 SOL в lamports

      const tx = await program.methods
        .deposit(amount)
        .accounts({
          vault: vaultPDA,
          user: publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      // ТРАНЗАКЦИЯ УСПЕШНА - ОБНОВЛЯЕМ ЛОКАЛЬНО
      if (vault) {
        const newBalance = vault.balance + 1; // Увеличиваем на 1 SOL
        setVault({
          ...vault,
          balance: newBalance
        });
      }

      setMessage(`Пополнено 1 SOL! Транзакция: ${tx}`);

    } catch (error: any) {
      console.error('Ошибка пополнения:', error);
      setMessage(`Ошибка: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Вывод средств - ЛОКАЛЬНОЕ ОБНОВЛЕНИЕ
  const withdraw = async () => {
    if (!program || !publicKey) {
      setMessage('Сначала подключите кошелек');
      return;
    }

    setLoading(true);
    setMessage('Вывод средств...');

    try {
      const { vaultPDA } = await getVaultPDA(publicKey);

      const tx = await program.methods
        .withdraw()
        .accounts({
          vault: vaultPDA,
          user: publicKey,
        })
        .rpc();

      // ТРАНЗАКЦИЯ УСПЕШНА - ОБНОВЛЯЕМ ЛОКАЛЬНО
      if (vault) {
        setVault({
          ...vault,
          balance: 0 // Обнуляем баланс после вывода
        });
      }

      setMessage(`Средства выведены! Транзакция: ${tx}`);

    } catch (error: any) {
      console.error('Ошибка вывода:', error);
      setMessage(`Ошибка: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Форматирование времени
  const formatTime = (timestamp: number): string => {
    return new Date(timestamp * 1000).toLocaleString('ru-RU');
  };

  // Проверка доступности вывода
  const canWithdraw = vault && vault.balance > 0 && Date.now() / 1000 >= vault.unlockTime;

  // Определяем, должна ли быть заблокирована кнопка создания
  const isCreateButtonDisabled = loading || !program || !connected || checkingVault || vault !== null;

  return (
    <div style={{ 
      padding: '20px', 
      fontFamily: 'Arial, sans-serif', 
      maxWidth: '800px', 
      margin: '0 auto',
      minHeight: '100vh'
    }}>
      <h1 style={{ 
        textAlign: 'center', 
        color: '#2c3e50',
        marginBottom: '30px',
        fontSize: '2.5rem',
        fontWeight: '300'
      }}>
        🔐 LockIt - Сберегательная ячейка
      </h1>
      
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        marginBottom: '30px'
      }}>
        <WalletMultiButton />
      </div>

      {message && (
        <div style={{ 
          marginBottom: '20px', 
          padding: '15px', 
          backgroundColor: message.includes('Ошибка') ? '#ffebee' : '#e8f5e8',
          border: `1px solid ${message.includes('Ошибка') ? '#f44336' : '#4caf50'}`,
          borderRadius: '8px',
          textAlign: 'center',
          fontSize: '16px'
        }}>
          {message}
        </div>
      )}

      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        gap: '15px',
        marginBottom: '30px',
        flexWrap: 'wrap'
      }}>
        <button 
          onClick={createVault} 
          disabled={isCreateButtonDisabled}
          style={{
            padding: '15px 25px',
            backgroundColor: isCreateButtonDisabled ? '#95a5a6' : '#3498db',
            color: 'white',
            border: 'none',
            borderRadius: '10px',
            cursor: isCreateButtonDisabled ? 'not-allowed' : 'pointer',
            fontSize: '16px',
            fontWeight: '600',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
            transition: 'all 0.3s ease',
            opacity: isCreateButtonDisabled ? 0.6 : 1
          }}
          onMouseOver={(e) => {
            if (!isCreateButtonDisabled) {
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 6px 8px rgba(0, 0, 0, 0.15)';
            }
          }}
          onMouseOut={(e) => {
            if (!isCreateButtonDisabled) {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
            }
          }}
        >
          {checkingVault ? 'Проверка...' : 'Создать ячейку'}
        </button>
        
        <button 
          onClick={deposit} 
          disabled={loading || !program || !connected || !vault}
          style={{
            padding: '15px 25px',
            backgroundColor: !vault ? '#95a5a6' : '#2ecc71',
            color: 'white',
            border: 'none',
            borderRadius: '10px',
            cursor: !vault ? 'not-allowed' : 'pointer',
            fontSize: '16px',
            fontWeight: '600',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
            transition: 'all 0.3s ease',
            opacity: !vault ? 0.6 : 1
          }}
          onMouseOver={(e) => {
            if (vault) {
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 6px 8px rgba(0, 0, 0, 0.15)';
            }
          }}
          onMouseOut={(e) => {
            if (vault) {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
            }
          }}
        >
          Положить 1 SOL
        </button>
        
        <button 
          onClick={withdraw} 
          disabled={loading || !program || !connected || !canWithdraw}
          style={{
            padding: '15px 25px',
            backgroundColor: !canWithdraw ? '#95a5a6' : '#e74c3c',
            color: 'white',
            border: 'none',
            borderRadius: '10px',
            cursor: !canWithdraw ? 'not-allowed' : 'pointer',
            fontSize: '16px',
            fontWeight: '600',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
            transition: 'all 0.3s ease',
            opacity: !canWithdraw ? 0.6 : 1
          }}
          onMouseOver={(e) => {
            if (canWithdraw) {
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 6px 8px rgba(0, 0, 0, 0.15)';
            }
          }}
          onMouseOut={(e) => {
            if (canWithdraw) {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
            }
          }}
        >
          Вывести средства
        </button>
      </div>

      {checkingVault && (
        <div style={{ 
          marginBottom: '20px', 
          padding: '15px', 
          textAlign: 'center',
          backgroundColor: 'rgba(255, 243, 224, 0.9)',
          borderRadius: '10px',
          fontSize: '16px',
          fontWeight: '600'
        }}>
          🔍 Проверяем наличие ячейки...
        </div>
      )}

      {vault && (
        <div style={{ 
          padding: '25px', 
          backgroundColor: 'rgba(255, 255, 255, 0.9)', 
          borderRadius: '15px',
          border: '2px solid #3498db',
          marginBottom: '30px',
          boxShadow: '0 8px 25px rgba(0, 0, 0, 0.1)',
          backdropFilter: 'blur(10px)'
        }}>
          <h3 style={{ 
            color: '#2c3e50', 
            marginBottom: '20px',
            fontSize: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}>
            📦 Информация о ячейке:
          </h3>
          <div style={{ lineHeight: '1.8' }}>
            <p><strong>Владелец:</strong> {vault.owner.toString().slice(0, 8)}...{vault.owner.toString().slice(-8)}</p>
            <p><strong>Баланс:</strong> <span style={{ fontWeight: 'bold', color: '#27ae60' }}>{vault.balance} SOL</span></p>
            <p><strong>Время разблокировки:</strong> {formatTime(vault.unlockTime)}</p>
            <p><strong>Статус:</strong> 
              <span style={{ 
                color: Date.now() / 1000 >= vault.unlockTime ? '#27ae60' : '#e74c3c',
                fontWeight: 'bold',
                marginLeft: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}>
                {Date.now() / 1000 >= vault.unlockTime ? '🔓 Разблокирована' : '🔒 Заблокирована'}
              </span>
            </p>
            {/* <p><strong>Bump:</strong> {vault.bump}</p> */}
          </div>
        </div>
      )}

      {loading && (
        <div style={{ 
          marginTop: '20px', 
          padding: '15px', 
          textAlign: 'center',
          backgroundColor: 'rgba(255, 243, 224, 0.9)',
          borderRadius: '10px',
          fontSize: '16px',
          fontWeight: '600'
        }}>
          ⏳ Обработка транзакции...
        </div>
      )}

      <div style={{ 
        marginTop: '30px', 
        padding: '20px', 
        backgroundColor: 'rgba(255, 255, 255, 0.8)', 
        borderRadius: '12px',
        fontSize: '15px',
        boxShadow: '0 4px 15px rgba(0, 0, 0, 0.1)'
      }}>
        <h4 style={{ color: '#2c3e50', marginBottom: '15px' }}>ℹ️ Инструкция:</h4>
        <ol style={{ lineHeight: '1.6', paddingLeft: '20px' }}>
          <li>Подключите кошелек (Phantom)</li>
          <li>Программа автоматически инициализируется</li>
          <li>Создайте ячейку (можно только одну)</li>
          <li>Пополните ячейку 1 SOL</li>
          <li>Выведите средства после разблокировки</li>
        </ol>
        <p style={{ marginTop: '15px', fontWeight: '600' }}><strong>Сеть:</strong> Devnet</p>
      </div>
    </div>
  );
};

export default App;