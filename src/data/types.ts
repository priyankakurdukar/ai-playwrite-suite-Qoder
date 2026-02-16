export interface ReferentialDataSet {
  id: string;
  name: string;
  description: string;
  category: string;
  fields: ReferentialField[];
  records: Record<string, unknown>[];
  lastUpdated: string;
}

export interface ReferentialField {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'enum';
  description: string;
  enumValues?: string[];
}

export interface MockDataTemplate {
  id: string;
  name: string;
  description: string;
  workflowName: string;
  fields: MockField[];
}

export interface MockField {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'email' | 'phone' | 'address' | 'name' | 'custom';
  label: string;
  defaultValue: string;
  editable: boolean;
  required: boolean;
  validation?: ValidationRule;
  generator?: string; // Generator function name
  dependsOn?: string; // Field dependency
}

export interface ValidationRule {
  type: 'regex' | 'range' | 'length' | 'custom';
  value: string;
  message: string;
}

export interface DataProfile {
  id: string;
  name: string;
  scenarioId: string;
  referentialSets: string[]; // IDs of referential data sets to use
  mockOverrides: Record<string, string>; // field name -> custom value
  createdAt: string;
}

export interface DataSnapshot {
  profileId: string;
  timestamp: string;
  allData: Record<string, unknown>;
  referentialData: Record<string, unknown>;
  mockData: Record<string, unknown>;
}
