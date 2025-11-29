export const IDL = {
  version: "0.1.0",
  name: "lockit",
  address: "CB81GRLWi7AjR6KDFawvbzfH3xQkCQh5YZznA7XzS7q6",
  metadata: {
    name: "lockit",
    version: "0.1.0",
    spec: "0.1.0",
  },
  instructions: [
    {
      name: "createVault",
      accounts: [
        {
          name: "vault",
          isMut: true,
          isSigner: false,
        },
        {
          name: "user",
          isMut: true,
          isSigner: true,
        },
        {
          name: "systemProgram",
          isMut: false,
          isSigner: false,
        },
      ],
      args: [
        {
          name: "unlockDays",
          type: "u64",
        },
      ],
      discriminator: [0, 230, 7, 124, 251, 216, 22, 39], // Добавьте discriminator
    },
    {
      name: "deposit",
      accounts: [
        {
          name: "vault",
          isMut: true,
          isSigner: false,
        },
        {
          name: "user",
          isMut: true,
          isSigner: true,
        },
        {
          name: "systemProgram",
          isMut: false,
          isSigner: false,
        },
      ],
      args: [
        {
          name: "amount",
          type: "u64",
        },
      ],
      discriminator: [182, 16, 247, 184, 112, 250, 169, 31], // Добавьте discriminator
    },
    {
      name: "withdraw",
      accounts: [
        {
          name: "vault",
          isMut: true,
          isSigner: false,
        },
        {
          name: "user",
          isMut: true,
          isSigner: true,
        },
      ],
      args: [],
      discriminator: [183, 18, 70, 156, 148, 109, 161, 34], // Добавьте discriminator
    },
  ],
  accounts: [
    {
      name: "Vault",
      type: {
        kind: "struct",
        fields: [
          {
            name: "owner",
            type: "publicKey",
          },
          {
            name: "balance",
            type: "u64",
          },
          {
            name: "unlockTime",
            type: "i64",
          },
          {
            name: "bump",
            type: "u8",
          },
        ],
      },
    },
  ],
  errors: [
    {
      code: 6000,
      name: "InvalidDays",
      msg: "Unlock period must be 1–365 days",
    },
    {
      code: 6001,
      name: "ZeroAmount",
      msg: "Amount must be > 0",
    },
    {
      code: 6002,
      name: "NotOwner",
      msg: "Not the vault owner",
    },
    {
      code: 6003,
      name: "StillLocked",
      msg: "Funds are still locked",
    },
    {
      code: 6004,
      name: "ZeroBalance",
      msg: "Vault is empty",
    },
    {
      code: 6005,
      name: "MathOverflow",
      msg: "Math overflow",
    },
  ],
};