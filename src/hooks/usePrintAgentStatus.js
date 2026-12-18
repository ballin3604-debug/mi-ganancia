import { useEffect, useState } from 'react';
import {
  getPrintAgentConfig,
  getPrintAgentStatus,
  refreshPrintAgentStatus,
  startPrintAgentMonitor,
  subscribePrintAgentStatus,
  wakePrintAgent,
} from '../services/printAgent';

export function usePrintAgentStatus({ isDesktop = false, autoStart = false, businessId = null } = {}) {
  const [config, setConfig] = useState(() => getPrintAgentConfig(businessId));
  const [agent, setAgent] = useState(() => getPrintAgentStatus());

  useEffect(() => {
    setConfig(getPrintAgentConfig(businessId));
  }, [businessId]);

  useEffect(() => {
    const syncConfig = (event) => {
      setConfig(event?.detail || getPrintAgentConfig(businessId));
    };
    window.addEventListener('mg-print-agent-changed', syncConfig);
    window.addEventListener('storage', syncConfig);
    return () => {
      window.removeEventListener('mg-print-agent-changed', syncConfig);
      window.removeEventListener('storage', syncConfig);
    };
  }, [businessId]);

  useEffect(() => subscribePrintAgentStatus(setAgent), []);

  useEffect(() => {
    if (!autoStart || !isDesktop) return undefined;
    return startPrintAgentMonitor({ isDesktop: true });
  }, [autoStart, isDesktop]);

  return {
    config,
    ...agent,
    refresh: () => refreshPrintAgentStatus({ retries: 2, retryDelayMs: 500, silent: false }),
    wake: () => wakePrintAgent(),
  };
}
