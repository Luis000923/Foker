/**
 * Ecosystem Registry (ADR-046 §6): solo el contrato. Esta versión no implementa ningún registro
 * remoto ni transmite datos; `ecosystemRecord` construye en local el registro que una integración
 * futura podría publicar con consentimiento explícito. No incluye nombres, rutas ni datos personales.
 */
export interface EcosystemRecord {
  schemaVersion: 1;
  framework: 'Foker';
  frameworkRepository: string;
  frameworkVersion?: string;
  /** Ecosistemas detectados por los adaptadores de metadatos (p. ej. `node`). */
  ecosystems: string[];
  attribution: { readme: boolean; fokerFile: boolean; metadata: boolean };
}

/** Destino de publicación de un registro. Ninguna implementación se incluye ni se registra por defecto. */
export interface EcosystemRegistry {
  readonly id: string;
  publish(record: EcosystemRecord): Promise<{ accepted: boolean; reference?: string }>;
}
