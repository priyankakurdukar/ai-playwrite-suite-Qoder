import { DataRequirement } from '../agent/types';
import { logger } from '../config/logger';

/**
 * Pre-defined financial instruments for trading tests
 */
const INSTRUMENTS = [
  { ticker: 'AAPL', name: 'Apple Inc.', isin: 'US0378331005', exchange: 'NASDAQ' },
  { ticker: 'GOOGL', name: 'Alphabet Inc.', isin: 'US02079K3059', exchange: 'NASDAQ' },
  { ticker: 'MSFT', name: 'Microsoft Corporation', isin: 'US5949181045', exchange: 'NASDAQ' },
  { ticker: 'AMZN', name: 'Amazon.com Inc.', isin: 'US0231351067', exchange: 'NASDAQ' },
  { ticker: 'TSLA', name: 'Tesla Inc.', isin: 'US88160R1014', exchange: 'NASDAQ' },
  { ticker: 'JPM', name: 'JPMorgan Chase & Co.', isin: 'US46625H1005', exchange: 'NYSE' },
  { ticker: 'BAC', name: 'Bank of America Corp', isin: 'US0605051046', exchange: 'NYSE' },
  { ticker: 'GS', name: 'Goldman Sachs Group Inc.', isin: 'US38141G1040', exchange: 'NYSE' },
  { ticker: 'MS', name: 'Morgan Stanley', isin: 'US6174464486', exchange: 'NYSE' },
  { ticker: 'C', name: 'Citigroup Inc.', isin: 'US1729674242', exchange: 'NYSE' },
];

/**
 * Order types for trading
 */
const ORDER_TYPES = ['market', 'limit', 'stop', 'stop_limit', 'trailing_stop'];

/**
 * Order sides
 */
const ORDER_SIDES = ['buy', 'sell'];

/**
 * Time in force options
 */
const TIME_IN_FORCE = ['day', 'gtc', 'ioc', 'fok'];

/**
 * Account types
 */
const ACCOUNT_TYPES = ['individual', 'joint', 'corporate', 'trust', 'ira'];

/**
 * Random utility functions
 */
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFloat(min: number, max: number, decimals: number = 2): number {
  const value = Math.random() * (max - min) + min;
  return parseFloat(value.toFixed(decimals));
}

function randomElement<T>(array: T[]): T {
  return array[randomInt(0, array.length - 1)];
}

function generateAccountNumber(): string {
  return `ACC${randomInt(100000, 999999)}`;
}

function generateOrderId(): string {
  return `ORD${Date.now()}${randomInt(1000, 9999)}`;
}

function generateClientId(): string {
  return `CLI${randomInt(10000, 99999)}`;
}

function generateTradeId(): string {
  return `TRD${Date.now()}${randomInt(100, 999)}`;
}

function generateISIN(): string {
  const country = 'US';
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let nsin = '';
  for (let i = 0; i < 9; i++) {
    nsin += chars[randomInt(0, chars.length - 1)];
  }
  return `${country}${nsin}`;
}

function generateEmail(prefix: string): string {
  const domains = ['test.com', 'example.com', 'trading.test'];
  return `${prefix}${randomInt(100, 999)}@${randomElement(domains)}`;
}

function generateDate(daysOffset: number = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return date.toISOString().split('T')[0];
}

function generateTimestamp(): string {
  return new Date().toISOString();
}

/**
 * Generator functions for specific field types
 */
const FIELD_GENERATORS: Record<string, () => string> = {
  // Instrument fields
  instrument: () => randomElement(INSTRUMENTS).ticker,
  ticker: () => randomElement(INSTRUMENTS).ticker,
  isin: () => randomElement(INSTRUMENTS).isin,
  instrumentName: () => randomElement(INSTRUMENTS).name,
  exchange: () => randomElement(INSTRUMENTS).exchange,

  // Order fields
  quantity: () => String(randomInt(100, 10000)),
  price: () => String(randomFloat(10, 500, 2)),
  limitPrice: () => String(randomFloat(10, 500, 2)),
  stopPrice: () => String(randomFloat(10, 500, 2)),
  orderType: () => randomElement(ORDER_TYPES),
  side: () => randomElement(ORDER_SIDES),
  timeInForce: () => randomElement(TIME_IN_FORCE),
  orderId: () => generateOrderId(),

  // Account fields
  accountNumber: () => generateAccountNumber(),
  accountType: () => randomElement(ACCOUNT_TYPES),
  clientId: () => generateClientId(),
  
  // Trade fields
  tradeId: () => generateTradeId(),
  executionPrice: () => String(randomFloat(10, 500, 2)),
  executedQuantity: () => String(randomInt(100, 10000)),
  commission: () => String(randomFloat(0.5, 25, 2)),
  
  // Date/Time fields
  tradeDate: () => generateDate(),
  settlementDate: () => generateDate(2),
  expirationDate: () => generateDate(30),
  timestamp: () => generateTimestamp(),
  
  // Contact fields
  email: () => generateEmail('trader'),
  phone: () => `+1${randomInt(200, 999)}${randomInt(1000000, 9999999)}`,
  
  // Portfolio fields
  portfolioValue: () => String(randomFloat(10000, 1000000, 2)),
  cashBalance: () => String(randomFloat(1000, 100000, 2)),
  marketValue: () => String(randomFloat(5000, 500000, 2)),
  unrealizedPnL: () => String(randomFloat(-10000, 50000, 2)),
  realizedPnL: () => String(randomFloat(-5000, 25000, 2)),
  
  // Market data fields
  bid: () => String(randomFloat(10, 500, 2)),
  ask: () => String(randomFloat(10, 500, 2)),
  last: () => String(randomFloat(10, 500, 2)),
  volume: () => String(randomInt(100000, 10000000)),
  change: () => String(randomFloat(-10, 10, 2)),
  changePercent: () => String(randomFloat(-5, 5, 2)),
  
  // Misc
  notes: () => `Test notes generated at ${generateTimestamp()}`,
  reference: () => `REF${randomInt(100000, 999999)}`,
};

/**
 * MockDataGenerator - Generates realistic financial test data
 * 
 * Generates mock data for test scenarios based on data requirements.
 * Supports user overrides and validation rules.
 */
class MockDataGenerator {
  /**
   * Generate mock data for an array of data requirements
   * @param requirements - The data requirements from a scenario
   * @returns A record of field names to generated values
   */
  generate(requirements: DataRequirement[]): Record<string, string> {
    const data: Record<string, string> = {};

    for (const req of requirements) {
      // Skip referential data - those come from referentialStore
      if (req.type === 'referential') {
        continue;
      }

      // Use default value if provided and field is not editable
      if (req.defaultValue && !req.editable) {
        data[req.field] = req.defaultValue;
        continue;
      }

      // If options are provided, pick a random one
      if (req.options && req.options.length > 0) {
        data[req.field] = randomElement(req.options);
        continue;
      }

      // Try to find a generator for this field type
      const generator = this.findGenerator(req.field);
      if (generator) {
        let value = generator();
        
        // Apply validation rule if present
        if (req.validationRule) {
          value = this.applyValidation(value, req.validationRule);
        }
        
        data[req.field] = value;
      } else {
        // Default fallback
        data[req.field] = req.defaultValue || `mock_${req.field}_${randomInt(1000, 9999)}`;
      }
    }

    logger.debug(`Generated mock data for ${Object.keys(data).length} fields`);
    return data;
  }

  /**
   * Apply user overrides to generated data
   * @param data - The generated mock data
   * @param overrides - User-provided overrides
   * @returns Merged data with overrides applied
   */
  applyOverrides(
    data: Record<string, string>,
    overrides: Record<string, string>
  ): Record<string, string> {
    const result = { ...data };
    
    for (const [key, value] of Object.entries(overrides)) {
      if (value !== undefined && value !== null && value !== '') {
        result[key] = value;
      }
    }

    logger.debug(`Applied ${Object.keys(overrides).length} overrides to mock data`);
    return result;
  }

  /**
   * Generate a complete instrument object
   */
  generateInstrument(): Record<string, string> {
    const instrument = randomElement(INSTRUMENTS);
    return {
      ticker: instrument.ticker,
      name: instrument.name,
      isin: instrument.isin,
      exchange: instrument.exchange,
    };
  }

  /**
   * Generate a complete order object
   */
  generateOrder(): Record<string, string> {
    const instrument = randomElement(INSTRUMENTS);
    const side = randomElement(ORDER_SIDES);
    const orderType = randomElement(ORDER_TYPES);
    const quantity = randomInt(100, 10000);
    const price = randomFloat(10, 500, 2);

    return {
      orderId: generateOrderId(),
      ticker: instrument.ticker,
      instrumentName: instrument.name,
      side,
      orderType,
      quantity: String(quantity),
      price: String(price),
      limitPrice: orderType.includes('limit') ? String(price) : '',
      stopPrice: orderType.includes('stop') ? String(price * 0.95) : '',
      timeInForce: randomElement(TIME_IN_FORCE),
      accountNumber: generateAccountNumber(),
      clientId: generateClientId(),
      timestamp: generateTimestamp(),
    };
  }

  /**
   * Generate a complete trade/execution object
   */
  generateTrade(): Record<string, string> {
    const order = this.generateOrder();
    const executionPrice = randomFloat(
      parseFloat(order.price) * 0.99,
      parseFloat(order.price) * 1.01,
      2
    );

    return {
      ...order,
      tradeId: generateTradeId(),
      executionPrice: String(executionPrice),
      executedQuantity: order.quantity,
      commission: String(randomFloat(0.5, 25, 2)),
      tradeDate: generateDate(),
      settlementDate: generateDate(2),
      status: 'filled',
    };
  }

  /**
   * Generate portfolio holdings
   * @param count - Number of holdings to generate
   */
  generateHoldings(count: number = 5): Record<string, string>[] {
    const holdings: Record<string, string>[] = [];
    const usedTickers = new Set<string>();

    for (let i = 0; i < count && i < INSTRUMENTS.length; i++) {
      let instrument = randomElement(INSTRUMENTS);
      while (usedTickers.has(instrument.ticker)) {
        instrument = randomElement(INSTRUMENTS);
      }
      usedTickers.add(instrument.ticker);

      const quantity = randomInt(100, 5000);
      const avgCost = randomFloat(50, 300, 2);
      const currentPrice = randomFloat(avgCost * 0.8, avgCost * 1.3, 2);
      const marketValue = quantity * currentPrice;
      const unrealizedPnL = marketValue - (quantity * avgCost);

      holdings.push({
        ticker: instrument.ticker,
        name: instrument.name,
        isin: instrument.isin,
        quantity: String(quantity),
        avgCost: String(avgCost),
        currentPrice: String(currentPrice),
        marketValue: String(marketValue.toFixed(2)),
        unrealizedPnL: String(unrealizedPnL.toFixed(2)),
        unrealizedPnLPercent: String(((unrealizedPnL / (quantity * avgCost)) * 100).toFixed(2)),
      });
    }

    return holdings;
  }

  /**
   * Find a generator function for a field name
   */
  private findGenerator(fieldName: string): (() => string) | undefined {
    // Direct match
    if (FIELD_GENERATORS[fieldName]) {
      return FIELD_GENERATORS[fieldName];
    }

    // Case-insensitive match
    const lowerField = fieldName.toLowerCase();
    for (const [key, gen] of Object.entries(FIELD_GENERATORS)) {
      if (key.toLowerCase() === lowerField) {
        return gen;
      }
    }

    // Partial match (e.g., "clientEmail" matches "email")
    for (const [key, gen] of Object.entries(FIELD_GENERATORS)) {
      if (lowerField.includes(key.toLowerCase())) {
        return gen;
      }
    }

    return undefined;
  }

  /**
   * Apply a validation rule to a generated value
   */
  private applyValidation(value: string, rule: string): string {
    try {
      // Handle range validation (e.g., "range:100-10000")
      if (rule.startsWith('range:')) {
        const [min, max] = rule.substring(6).split('-').map(Number);
        const numValue = parseFloat(value);
        if (numValue < min) return String(min);
        if (numValue > max) return String(max);
      }

      // Handle length validation (e.g., "length:5-10")
      if (rule.startsWith('length:')) {
        const [min, max] = rule.substring(7).split('-').map(Number);
        if (value.length < min) {
          return value.padEnd(min, '0');
        }
        if (value.length > max) {
          return value.substring(0, max);
        }
      }

      // Handle regex validation - regenerate if doesn't match
      if (rule.startsWith('regex:')) {
        const pattern = new RegExp(rule.substring(6));
        if (!pattern.test(value)) {
          logger.warn(`Value "${value}" doesn't match validation rule: ${rule}`);
        }
      }
    } catch (error) {
      logger.warn(`Failed to apply validation rule "${rule}": ${error}`);
    }

    return value;
  }
}

// Singleton instance
export const mockDataGenerator = new MockDataGenerator();
export default mockDataGenerator;
