"use client";

import React, { FC, ReactNode, useMemo } from "react";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { clusterApiUrl } from "@solana/web3.js";

export interface WalletContextProviderProps {
  children: ReactNode;
}

export const WalletContextProvider: FC<WalletContextProviderProps> = ({
  children,
}) => {
  const envNetwork = process.env.NEXT_PUBLIC_SOLANA_NETWORK || "localnet";

  const endpoint = useMemo(() => {
    if (process.env.NEXT_PUBLIC_SOLANA_RPC_URL) {
      return process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
    }
    if (envNetwork === "mainnet-beta") {
      return clusterApiUrl(WalletAdapterNetwork.Mainnet);
    }
    if (envNetwork === "devnet") {
      return clusterApiUrl(WalletAdapterNetwork.Devnet);
    }
    return "http://127.0.0.1:8899";
  }, [envNetwork]);

  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  const ConnectionProviderComponent = ConnectionProvider as any;
  const WalletProviderComponent = WalletProvider as any;
  const WalletModalProviderComponent = WalletModalProvider as any;

  return (
    <ConnectionProviderComponent endpoint={endpoint}>
      <WalletProviderComponent wallets={wallets} autoConnect>
        <WalletModalProviderComponent>
          {children}
        </WalletModalProviderComponent>
      </WalletProviderComponent>
    </ConnectionProviderComponent>
  );
};
