export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_categories: {
        Row: {
          id: string
          name: string
          type: Database["public"]["Enums"]["account_type"]
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          type: Database["public"]["Enums"]["account_type"]
        }
        Update: {
          id?: string
          name?: string
          type?: Database["public"]["Enums"]["account_type"]
        }
        Relationships: []
      }
      accounting_closes: {
        Row: {
          closed_at: string
          closed_by: string | null
          closed_through: string
          id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by?: string | null
          closed_through: string
          id?: string
          reason: string
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          closed_through?: string
          id?: string
          reason?: string
        }
        Relationships: []
      }
      accounts: {
        Row: {
          active: boolean
          category_id: string | null
          code: string
          is_system: boolean
          liquidity: string | null
          name: string
          type: Database["public"]["Enums"]["account_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_id?: string | null
          code: string
          is_system?: boolean
          liquidity?: string | null
          name: string
          type: Database["public"]["Enums"]["account_type"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: string | null
          code?: string
          is_system?: boolean
          liquidity?: string | null
          name?: string
          type?: Database["public"]["Enums"]["account_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "account_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          check_in: string | null
          check_out: string | null
          check_out_next_day: boolean
          code: Database["public"]["Enums"]["attendance_code"]
          employee_id: string
          scheduled_minutes: number | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string | null
          check_out?: string | null
          check_out_next_day?: boolean
          code: Database["public"]["Enums"]["attendance_code"]
          employee_id: string
          scheduled_minutes?: number | null
          work_date: string
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          check_out_next_day?: boolean
          code?: Database["public"]["Enums"]["attendance_code"]
          employee_id?: string
          scheduled_minutes?: number | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          after: NonNullable<Json>
          at: string
          before: NonNullable<Json>
          id: string
          reason: string
          record_id: string
          role: Database["public"]["Enums"]["app_role"] | null
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          after: NonNullable<Json>
          at?: string
          before: NonNullable<Json>
          id?: string
          reason: string
          record_id: string
          role?: Database["public"]["Enums"]["app_role"] | null
          table_name: string
          user_id?: string | null
        }
        Update: {
          after?: NonNullable<Json>
          at?: string
          before?: NonNullable<Json>
          id?: string
          reason?: string
          record_id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      bom_lines: {
        Row: {
          allowance_pct: number
          bom_id: string
          component_item_id: string
          consumption_mode: string
          id: string
          qty_per_parent: number
          unit: Database["public"]["Enums"]["base_unit"]
        }
        ComputedFields: never
        Insert: {
          allowance_pct?: number
          bom_id: string
          component_item_id: string
          consumption_mode: string
          id?: string
          qty_per_parent: number
          unit: Database["public"]["Enums"]["base_unit"]
        }
        Update: {
          allowance_pct?: number
          bom_id?: string
          component_item_id?: string
          consumption_mode?: string
          id?: string
          qty_per_parent?: number
          unit?: Database["public"]["Enums"]["base_unit"]
        }
        Relationships: [
          {
            foreignKeyName: "bom_lines_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bom_lines_component_item_id_fkey"
            columns: ["component_item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "bom_lines_component_item_id_fkey"
            columns: ["component_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      boms: {
        Row: {
          code: string
          created_at: string
          effective_date: string
          id: string
          level: number
          notes: string
          parent_item_id: string
          revision: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          effective_date: string
          id?: string
          level: number
          notes?: string
          parent_item_id: string
          revision: string
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          effective_date?: string
          id?: string
          level?: number
          notes?: string
          parent_item_id?: string
          revision?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "boms_parent_item_id_fkey"
            columns: ["parent_item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "boms_parent_item_id_fkey"
            columns: ["parent_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      company_settings: {
        Row: {
          address: string
          copper_tolerance_pct: number
          fiscal_year_start_month: number
          id: boolean
          name: string
          ntn: string | null
          strn: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          copper_tolerance_pct?: number
          fiscal_year_start_month?: number
          id?: boolean
          name: string
          ntn?: string | null
          strn?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string
          copper_tolerance_pct?: number
          fiscal_year_start_month?: number
          id?: boolean
          name?: string
          ntn?: string | null
          strn?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      cost_adjustment_lines: {
        Row: {
          cost_adjustment_id: string
          delta_assembly: number
          delta_materials: number
          delta_overhead: number
          delta_scrap: number
          delta_unclassified: number
          delta_winding: number
          id: string
          item_id: string | null
          stock_movement_id: string | null
        }
        ComputedFields: never
        Insert: {
          cost_adjustment_id: string
          delta_assembly?: number
          delta_materials?: number
          delta_overhead?: number
          delta_scrap?: number
          delta_unclassified?: number
          delta_winding?: number
          id?: string
          item_id?: string | null
          stock_movement_id?: string | null
        }
        Update: {
          cost_adjustment_id?: string
          delta_assembly?: number
          delta_materials?: number
          delta_overhead?: number
          delta_scrap?: number
          delta_unclassified?: number
          delta_winding?: number
          id?: string
          item_id?: string | null
          stock_movement_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_adjustment_lines_cost_adjustment_id_fkey"
            columns: ["cost_adjustment_id"]
            isOneToOne: false
            referencedRelation: "cost_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_adjustment_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "cost_adjustment_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_adjustment_lines_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_adjustments: {
        Row: {
          adjustment_date: string
          amount: number
          created_at: string
          created_by: string | null
          goods_receipt_id: string | null
          id: string
          landed_cost: number
          number: string
          production_run_id: string | null
          purchase_invoice_id: string | null
          rate: number
          reason: string
        }
        ComputedFields: never
        Insert: {
          adjustment_date: string
          amount: number
          created_at?: string
          created_by?: string | null
          goods_receipt_id?: string | null
          id?: string
          landed_cost?: number
          number: string
          production_run_id?: string | null
          purchase_invoice_id?: string | null
          rate?: number
          reason: string
        }
        Update: {
          adjustment_date?: string
          amount?: number
          created_at?: string
          created_by?: string | null
          goods_receipt_id?: string | null
          id?: string
          landed_cost?: number
          number?: string
          production_run_id?: string | null
          purchase_invoice_id?: string | null
          rate?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_adjustments_goods_receipt_id_fkey"
            columns: ["goods_receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_adjustments_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: false
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_adjustments_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoice_balances"
            referencedColumns: ["purchase_invoice_id"]
          },
          {
            foreignKeyName: "cost_adjustments_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      crews: {
        Row: {
          active: boolean
          code: string
          department: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          department: string
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          code?: string
          department?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      customer_receipts: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          manual_invoice_ref: string | null
          method: Database["public"]["Enums"]["payment_method"]
          party_opening_id: string | null
          receipt_date: string
          receipt_number: string
          reference: string
          reversal_number: string | null
          reversed_on: string | null
          sales_invoice_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          manual_invoice_ref?: string | null
          method: Database["public"]["Enums"]["payment_method"]
          party_opening_id?: string | null
          receipt_date: string
          receipt_number: string
          reference?: string
          reversal_number?: string | null
          reversed_on?: string | null
          sales_invoice_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          manual_invoice_ref?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          party_opening_id?: string | null
          receipt_date?: string
          receipt_number?: string
          reference?: string
          reversal_number?: string | null
          reversed_on?: string | null
          sales_invoice_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_receipts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "customer_receipts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_receipts_party_opening_id_fkey"
            columns: ["party_opening_id"]
            isOneToOne: false
            referencedRelation: "party_openings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_receipts_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_balances"
            referencedColumns: ["sales_invoice_id"]
          },
          {
            foreignKeyName: "customer_receipts_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_refunds: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          number: string
          reason: string
          refund_date: string
          sales_invoice_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          method: Database["public"]["Enums"]["payment_method"]
          number: string
          reason: string
          refund_date: string
          sales_invoice_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          number?: string
          reason?: string
          refund_date?: string
          sales_invoice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_refunds_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_balances"
            referencedColumns: ["sales_invoice_id"]
          },
          {
            foreignKeyName: "customer_refunds_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          city: string
          cnic: string | null
          code: string
          contact_person: string | null
          created_at: string
          credit_limit: number
          customer_type: string
          email: string | null
          id: string
          mobile: string | null
          name: string
          notes: string | null
          ntn: string | null
          payment_terms_days: number
          phone: string
          province: string | null
          status: Database["public"]["Enums"]["record_status"]
          strn: string | null
          territory: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string
          cnic?: string | null
          code: string
          contact_person?: string | null
          created_at?: string
          credit_limit?: number
          customer_type?: string
          email?: string | null
          id?: string
          mobile?: string | null
          name: string
          notes?: string | null
          ntn?: string | null
          payment_terms_days?: number
          phone?: string
          province?: string | null
          status?: Database["public"]["Enums"]["record_status"]
          strn?: string | null
          territory?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string
          cnic?: string | null
          code?: string
          contact_person?: string | null
          created_at?: string
          credit_limit?: number
          customer_type?: string
          email?: string | null
          id?: string
          mobile?: string | null
          name?: string
          notes?: string | null
          ntn?: string | null
          payment_terms_days?: number
          phone?: string
          province?: string | null
          status?: Database["public"]["Enums"]["record_status"]
          strn?: string | null
          territory?: string
          updated_at?: string
        }
        Relationships: []
      }
      dispatches: {
        Row: {
          bilty_number: string
          cartons: number
          created_at: string
          created_by: string | null
          delivered_on: string | null
          dispatch_number: string
          dispatched_on: string | null
          driver_name: string | null
          id: string
          prepared_on: string
          sales_invoice_id: string
          status: Database["public"]["Enums"]["dispatch_status"] | null
          vehicle_number: string
        }
        ComputedFields: never
        Insert: {
          bilty_number?: string
          cartons?: number
          created_at?: string
          created_by?: string | null
          delivered_on?: string | null
          dispatch_number: string
          dispatched_on?: string | null
          driver_name?: string | null
          id?: string
          prepared_on: string
          sales_invoice_id: string
          status?: never
          vehicle_number?: string
        }
        Update: {
          bilty_number?: string
          cartons?: number
          created_at?: string
          created_by?: string | null
          delivered_on?: string | null
          dispatch_number?: string
          dispatched_on?: string | null
          driver_name?: string | null
          id?: string
          prepared_on?: string
          sales_invoice_id?: string
          status?: never
          vehicle_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispatches_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_balances"
            referencedColumns: ["sales_invoice_id"]
          },
          {
            foreignKeyName: "dispatches_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequences: {
        Row: {
          last_value: number
          prefix: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          prefix: string
          year: number
        }
        Update: {
          last_value?: number
          prefix?: string
          year?: number
        }
        Relationships: []
      }
      erp_record_history: {
        Row: {
          action: string
          after: Json | null
          at: string
          before: Json | null
          collection: string
          id: string
          record_key: string
          revision: number
          user_email: string | null
          user_id: string | null
          user_role: Database["public"]["Enums"]["app_role"] | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      erp_revision: {
        Row: { id: number; revision: number; updated_at: string; updated_by: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      employee_private: {
        Row: {
          bank_account: string | null
          bank_name: string | null
          base_rate: number
          cnic: string | null
          employee_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_account?: string | null
          bank_name?: string | null
          base_rate?: number
          cnic?: string | null
          employee_id: string
          updated_at?: string
        }
        Update: {
          bank_account?: string | null
          bank_name?: string | null
          base_rate?: number
          cnic?: string | null
          employee_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_private_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          code: string
          created_at: string
          crew_id: string | null
          crew_split_pct: number | null
          department: string
          designation: string
          earning_method: Database["public"]["Enums"]["earning_method"]
          id: string
          name: string
          pay_schedule: Database["public"]["Enums"]["pay_schedule"]
          phone: string
          shift_id: string | null
          start_date: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          crew_id?: string | null
          crew_split_pct?: number | null
          department: string
          designation: string
          earning_method: Database["public"]["Enums"]["earning_method"]
          id?: string
          name: string
          pay_schedule: Database["public"]["Enums"]["pay_schedule"]
          phone?: string
          shift_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          crew_id?: string | null
          crew_split_pct?: number | null
          department?: string
          designation?: string
          earning_method?: Database["public"]["Enums"]["earning_method"]
          id?: string
          name?: string
          pay_schedule?: Database["public"]["Enums"]["pay_schedule"]
          phone?: string
          shift_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employees_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipt_lines: {
        Row: {
          goods_receipt_id: string
          gross_weight_kg: number | null
          id: string
          item_id: string
          landed_cost: number
          measured_net_weight_kg: number | null
          purchase_order_line_id: string | null
          received_qty: number
          spool_count: number | null
          supplier_lot: string | null
          tare_weight_kg: number | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          goods_receipt_id: string
          gross_weight_kg?: number | null
          id?: string
          item_id: string
          landed_cost?: number
          measured_net_weight_kg?: number | null
          purchase_order_line_id?: string | null
          received_qty: number
          spool_count?: number | null
          supplier_lot?: string | null
          tare_weight_kg?: number | null
          unit_price: number
        }
        Update: {
          goods_receipt_id?: string
          gross_weight_kg?: number | null
          id?: string
          item_id?: string
          landed_cost?: number
          measured_net_weight_kg?: number | null
          purchase_order_line_id?: string | null
          received_qty?: number
          spool_count?: number | null
          supplier_lot?: string | null
          tare_weight_kg?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipt_lines_goods_receipt_id_fkey"
            columns: ["goods_receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_purchase_order_line_id_fkey"
            columns: ["purchase_order_line_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_line_progress"
            referencedColumns: ["purchase_order_line_id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_purchase_order_line_id_fkey"
            columns: ["purchase_order_line_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipts: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_ref: string | null
          driver_name: string | null
          grn_number: string
          id: string
          notes: string
          receipt_date: string
          reversed_on: string | null
          status: string
          supplier_id: string
          vehicle_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_ref?: string | null
          driver_name?: string | null
          grn_number: string
          id?: string
          notes?: string
          receipt_date: string
          reversed_on?: string | null
          status?: string
          supplier_id: string
          vehicle_number?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_ref?: string | null
          driver_name?: string | null
          grn_number?: string
          id?: string
          notes?: string
          receipt_date?: string
          reversed_on?: string | null
          status?: string
          supplier_id?: string
          vehicle_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "goods_receipts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      item_compatibility: {
        Row: {
          fan_item_id: string
          part_item_id: string
        }
        ComputedFields: never
        Insert: {
          fan_item_id: string
          part_item_id: string
        }
        Update: {
          fan_item_id?: string
          part_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_compatibility_fan_item_id_fkey"
            columns: ["fan_item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "item_compatibility_fan_item_id_fkey"
            columns: ["fan_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_compatibility_part_item_id_fkey"
            columns: ["part_item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "item_compatibility_part_item_id_fkey"
            columns: ["part_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          barcode: string | null
          base_unit: Database["public"]["Enums"]["base_unit"]
          category: string
          created_at: string
          fan_family: string | null
          id: string
          kind: Database["public"]["Enums"]["item_kind"] | null
          location: string | null
          name: string
          purchase_pack_name: string | null
          purchase_pack_qty: number | null
          reorder_level: number
          role: Database["public"]["Enums"]["item_role"]
          sku: string
          spec_note: string | null
          specs: NonNullable<Json>
          status: Database["public"]["Enums"]["record_status"]
          subtype: string | null
          supplier_reference: string | null
          tracking: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          base_unit: Database["public"]["Enums"]["base_unit"]
          category: string
          created_at?: string
          fan_family?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["item_kind"] | null
          location?: string | null
          name: string
          purchase_pack_name?: string | null
          purchase_pack_qty?: number | null
          reorder_level?: number
          role: Database["public"]["Enums"]["item_role"]
          sku: string
          spec_note?: string | null
          specs?: NonNullable<Json>
          status?: Database["public"]["Enums"]["record_status"]
          subtype?: string | null
          supplier_reference?: string | null
          tracking?: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          base_unit?: Database["public"]["Enums"]["base_unit"]
          category?: string
          created_at?: string
          fan_family?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["item_kind"] | null
          location?: string | null
          name?: string
          purchase_pack_name?: string | null
          purchase_pack_qty?: number | null
          reorder_level?: number
          role?: Database["public"]["Enums"]["item_role"]
          sku?: string
          spec_note?: string | null
          specs?: NonNullable<Json>
          status?: Database["public"]["Enums"]["record_status"]
          subtype?: string | null
          supplier_reference?: string | null
          tracking?: string
          updated_at?: string
        }
        Relationships: []
      }
      journal_entries: {
        Row: {
          cash_account_code: string | null
          cashbook_kind: string | null
          category: Database["public"]["Enums"]["journal_category"]
          created_at: string
          created_by: string | null
          customer_id: string | null
          description: string
          entry_date: string
          entry_no: string
          id: string
          offset_account_code: string | null
          related_ref: string | null
          reverses_entry_id: string | null
          source_ref: string
          supplier_id: string | null
        }
        ComputedFields: never
        Insert: {
          cash_account_code?: string | null
          cashbook_kind?: string | null
          category: Database["public"]["Enums"]["journal_category"]
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          description: string
          entry_date: string
          entry_no: string
          id?: string
          offset_account_code?: string | null
          related_ref?: string | null
          reverses_entry_id?: string | null
          source_ref: string
          supplier_id?: string | null
        }
        Update: {
          cash_account_code?: string | null
          cashbook_kind?: string | null
          category?: Database["public"]["Enums"]["journal_category"]
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          description?: string
          entry_date?: string
          entry_no?: string
          id?: string
          offset_account_code?: string | null
          related_ref?: string | null
          reverses_entry_id?: string | null
          source_ref?: string
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_cash_account_code_fkey"
            columns: ["cash_account_code"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_entries_cash_account_code_fkey"
            columns: ["cash_account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "journal_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_offset_account_code_fkey"
            columns: ["offset_account_code"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_entries_offset_account_code_fkey"
            columns: ["offset_account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_entries_reverses_entry_id_fkey"
            columns: ["reverses_entry_id"]
            isOneToOne: true
            referencedRelation: "expenses"
            referencedColumns: ["journal_entry_id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_entry_id_fkey"
            columns: ["reverses_entry_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "journal_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_code: string
          credit: number
          customer_id: string | null
          debit: number
          entry_date: string
          journal_entry_id: string
          line_no: number
          supplier_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_code: string
          credit?: number
          customer_id?: string | null
          debit?: number
          entry_date: string
          journal_entry_id: string
          line_no: number
          supplier_id?: string | null
        }
        Update: {
          account_code?: string
          credit?: number
          customer_id?: string | null
          debit?: number
          entry_date?: string
          journal_entry_id?: string
          line_no?: number
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_lines_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["journal_entry_id"]
          },
          {
            foreignKeyName: "journal_lines_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          from_date: string
          id: string
          reason: string
          status: string
          to_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          from_date: string
          id?: string
          reason: string
          status?: string
          to_date: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          from_date?: string
          id?: string
          reason?: string
          status?: string
          to_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      parchi_settlements: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          number: string
          parchi_id: string
          reference: string | null
          reversal_number: string | null
          reversal_reason: string | null
          reversed_on: string | null
          settlement_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          method: Database["public"]["Enums"]["payment_method"]
          number: string
          parchi_id: string
          reference?: string | null
          reversal_number?: string | null
          reversal_reason?: string | null
          reversed_on?: string | null
          settlement_date: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          number?: string
          parchi_id?: string
          reference?: string | null
          reversal_number?: string | null
          reversal_reason?: string | null
          reversed_on?: string | null
          settlement_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "parchi_settlements_parchi_id_fkey"
            columns: ["parchi_id"]
            isOneToOne: false
            referencedRelation: "parchis"
            referencedColumns: ["id"]
          },
        ]
      }
      parchis: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_on: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          direction: string
          due_date: string
          id: string
          issue_date: string
          notes: string | null
          number: string
          slip_number: string | null
          supplier_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          direction: string
          due_date: string
          id?: string
          issue_date: string
          notes?: string | null
          number: string
          slip_number?: string | null
          supplier_id?: string | null
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          direction?: string
          due_date?: string
          id?: string
          issue_date?: string
          notes?: string | null
          number?: string
          slip_number?: string | null
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parchis_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "parchis_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parchis_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "parchis_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      party_openings: {
        Row: {
          amount: number
          created_at: string
          customer_id: string | null
          due_date: string
          id: string
          number: string
          opening_date: string
          side: Database["public"]["Enums"]["party_side"]
          supplier_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          customer_id?: string | null
          due_date: string
          id?: string
          number: string
          opening_date: string
          side: Database["public"]["Enums"]["party_side"]
          supplier_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          customer_id?: string | null
          due_date?: string
          id?: string
          number?: string
          opening_date?: string
          side?: Database["public"]["Enums"]["party_side"]
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "party_openings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "party_openings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_openings_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "party_openings_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_vouchers: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          crew_id: string | null
          id: string
          journal_entry_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          party_opening_id: string | null
          payee_type: string
          purchase_invoice_id: string | null
          reconciled_on: string | null
          reversal_number: string | null
          reversed_on: string | null
          supplier_id: string | null
          theka_line_id: string | null
          voucher_date: string
          voucher_no: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          id?: string
          journal_entry_id?: string | null
          method: Database["public"]["Enums"]["payment_method"]
          party_opening_id?: string | null
          payee_type: string
          purchase_invoice_id?: string | null
          reconciled_on?: string | null
          reversal_number?: string | null
          reversed_on?: string | null
          supplier_id?: string | null
          theka_line_id?: string | null
          voucher_date: string
          voucher_no: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          id?: string
          journal_entry_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          party_opening_id?: string | null
          payee_type?: string
          purchase_invoice_id?: string | null
          reconciled_on?: string | null
          reversal_number?: string | null
          reversed_on?: string | null
          supplier_id?: string | null
          theka_line_id?: string | null
          voucher_date?: string
          voucher_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_vouchers_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_vouchers_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: true
            referencedRelation: "expenses"
            referencedColumns: ["journal_entry_id"]
          },
          {
            foreignKeyName: "payment_vouchers_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_vouchers_party_opening_id_fkey"
            columns: ["party_opening_id"]
            isOneToOne: false
            referencedRelation: "party_openings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_vouchers_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoice_balances"
            referencedColumns: ["purchase_invoice_id"]
          },
          {
            foreignKeyName: "payment_vouchers_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_vouchers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "payment_vouchers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_vouchers_theka_line_id_fkey"
            columns: ["theka_line_id"]
            isOneToOne: false
            referencedRelation: "theka_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      piece_rates: {
        Row: {
          effective_from: string
          id: string
          item_id: string
          operation: string
          rate_per_good_unit: number
        }
        ComputedFields: never
        Insert: {
          effective_from: string
          id?: string
          item_id: string
          operation: string
          rate_per_good_unit: number
        }
        Update: {
          effective_from?: string
          id?: string
          item_id?: string
          operation?: string
          rate_per_good_unit?: number
        }
        Relationships: [
          {
            foreignKeyName: "piece_rates_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "piece_rates_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      production_consumption: {
        Row: {
          actual_qty: number
          extra_rejected_qty: number
          id: string
          issued_qty: number | null
          item_id: string
          posted_value: number | null
          production_run_id: string
          proposed_qty: number
          receipt_ref: string | null
          returned_qty: number | null
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          actual_qty?: number
          extra_rejected_qty?: number
          id?: string
          issued_qty?: number | null
          item_id: string
          posted_value?: number | null
          production_run_id: string
          proposed_qty?: number
          receipt_ref?: string | null
          returned_qty?: number | null
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Update: {
          actual_qty?: number
          extra_rejected_qty?: number
          id?: string
          issued_qty?: number | null
          item_id?: string
          posted_value?: number | null
          production_run_id?: string
          proposed_qty?: number
          receipt_ref?: string | null
          returned_qty?: number | null
          unit?: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_consumption_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "production_consumption_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_consumption_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: false
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      production_runs: {
        Row: {
          actual_copper_kg: number | null
          approved_at: string | null
          approved_by: string | null
          batch_number: string
          bom_id: string
          created_at: string
          created_by: string | null
          crew_id: string | null
          direct_labor_cost: number
          good_qty: number
          id: string
          material_cost: number
          notes: string | null
          output_item_id: string
          piece_rate: number
          planned_copper_kg: number | null
          planned_qty: number
          recoverable_scrap_kg: number | null
          reject_qty: number
          run_date: string
          scrap_credit: number
          stage: Database["public"]["Enums"]["production_stage"]
          status: Database["public"]["Enums"]["production_status"]
          unit_output_cost: number
          updated_at: string
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          actual_copper_kg?: number | null
          approved_at?: string | null
          approved_by?: string | null
          batch_number: string
          bom_id: string
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          direct_labor_cost?: number
          good_qty?: number
          id?: string
          material_cost?: number
          notes?: string | null
          output_item_id: string
          piece_rate?: number
          planned_copper_kg?: number | null
          planned_qty: number
          recoverable_scrap_kg?: number | null
          reject_qty?: number
          run_date: string
          scrap_credit?: number
          stage: Database["public"]["Enums"]["production_stage"]
          status?: Database["public"]["Enums"]["production_status"]
          unit_output_cost?: number
          updated_at?: string
          variance_reason?: string | null
        }
        Update: {
          actual_copper_kg?: number | null
          approved_at?: string | null
          approved_by?: string | null
          batch_number?: string
          bom_id?: string
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          direct_labor_cost?: number
          good_qty?: number
          id?: string
          material_cost?: number
          notes?: string | null
          output_item_id?: string
          piece_rate?: number
          planned_copper_kg?: number | null
          planned_qty?: number
          recoverable_scrap_kg?: number | null
          reject_qty?: number
          run_date?: string
          scrap_credit?: number
          stage?: Database["public"]["Enums"]["production_stage"]
          status?: Database["public"]["Enums"]["production_status"]
          unit_output_cost?: number
          updated_at?: string
          variance_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_runs_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_runs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_runs_output_item_id_fkey"
            columns: ["output_item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "production_runs_output_item_id_fkey"
            columns: ["output_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      production_scrap: {
        Row: {
          id: string
          item_id: string
          production_run_id: string
          quantity: number
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          production_run_id: string
          quantity: number
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Update: {
          id?: string
          item_id?: string
          production_run_id?: string
          quantity?: number
          unit?: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_scrap_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "production_scrap_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_scrap_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: false
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_invoice_receipts: {
        Row: {
          goods_receipt_id: string
          purchase_invoice_id: string
        }
        ComputedFields: never
        Insert: {
          goods_receipt_id: string
          purchase_invoice_id: string
        }
        Update: {
          goods_receipt_id?: string
          purchase_invoice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoice_receipts_goods_receipt_id_fkey"
            columns: ["goods_receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_receipts_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoice_balances"
            referencedColumns: ["purchase_invoice_id"]
          },
          {
            foreignKeyName: "purchase_invoice_receipts_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_invoices: {
        Row: {
          created_at: string
          created_by: string | null
          driver_name: string | null
          due_date: string
          id: string
          invoice_date: string
          invoice_number: string
          landed_cost: number
          match_status: string
          notes: string | null
          reversal_number: string | null
          reversed_on: string | null
          subtotal: number
          supplier_id: string
          supplier_reference: string | null
          total_amount: number | null
          vehicle_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          driver_name?: string | null
          due_date: string
          id?: string
          invoice_date: string
          invoice_number: string
          landed_cost?: number
          match_status?: string
          notes?: string | null
          reversal_number?: string | null
          reversed_on?: string | null
          subtotal: number
          supplier_id: string
          supplier_reference?: string | null
          total_amount?: never
          vehicle_number?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          driver_name?: string | null
          due_date?: string
          id?: string
          invoice_date?: string
          invoice_number?: string
          landed_cost?: number
          match_status?: string
          notes?: string | null
          reversal_number?: string | null
          reversed_on?: string | null
          subtotal?: number
          supplier_id?: string
          supplier_reference?: string | null
          total_amount?: never
          vehicle_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_lines: {
        Row: {
          id: string
          item_id: string
          ordered_qty: number
          purchase_order_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          ordered_qty: number
          purchase_order_id: string
          unit_price: number
        }
        Update: {
          id?: string
          item_id?: string
          ordered_qty?: number
          purchase_order_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "purchase_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_lines_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          cancelled_on: string | null
          created_at: string
          created_by: string | null
          expected_date: string | null
          id: string
          notes: string | null
          order_date: string
          po_number: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          expected_date?: string | null
          id?: string
          notes?: string | null
          order_date: string
          po_number: string
          supplier_id: string
        }
        Update: {
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          expected_date?: string | null
          id?: string
          notes?: string | null
          order_date?: string
          po_number?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_returns: {
        Row: {
          created_at: string
          created_by: string | null
          credit: number
          goods_receipt_id: string | null
          id: string
          item_id: string
          manual_rate: number | null
          manual_reference: string | null
          number: string
          purchase_invoice_id: string | null
          quantity: number
          reason: string
          return_date: string
          reversal_number: string | null
          reversed_on: string | null
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          credit: number
          goods_receipt_id?: string | null
          id?: string
          item_id: string
          manual_rate?: number | null
          manual_reference?: string | null
          number: string
          purchase_invoice_id?: string | null
          quantity: number
          reason: string
          return_date: string
          reversal_number?: string | null
          reversed_on?: string | null
          supplier_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          credit?: number
          goods_receipt_id?: string | null
          id?: string
          item_id?: string
          manual_rate?: number | null
          manual_reference?: string | null
          number?: string
          purchase_invoice_id?: string | null
          quantity?: number
          reason?: string
          return_date?: string
          reversal_number?: string | null
          reversed_on?: string | null
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_returns_goods_receipt_id_fkey"
            columns: ["goods_receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "purchase_returns_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoice_balances"
            referencedColumns: ["purchase_invoice_id"]
          },
          {
            foreignKeyName: "purchase_returns_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "purchase_returns_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoice_lines: {
        Row: {
          external_order_reference: string | null
          id: string
          item_id: string
          line_no: number
          line_total: number | null
          quantity: number
          sales_invoice_id: string
          sales_order_line_id: string | null
          stock_movement_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          external_order_reference?: string | null
          id?: string
          item_id: string
          line_no: number
          line_total?: never
          quantity: number
          sales_invoice_id: string
          sales_order_line_id?: string | null
          stock_movement_id?: string | null
          unit_price: number
        }
        Update: {
          external_order_reference?: string | null
          id?: string
          item_id?: string
          line_no?: number
          line_total?: never
          quantity?: number
          sales_invoice_id?: string
          sales_order_line_id?: string | null
          stock_movement_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoice_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "sales_invoice_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_lines_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_balances"
            referencedColumns: ["sales_invoice_id"]
          },
          {
            foreignKeyName: "sales_invoice_lines_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_lines_sales_order_line_id_fkey"
            columns: ["sales_order_line_id"]
            isOneToOne: false
            referencedRelation: "sales_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_lines_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: true
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoices: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          discount: number
          driver_name: string | null
          due_date: string
          external_order_reference: string | null
          id: string
          invoice_date: string
          invoice_number: string
          notes: string | null
          sales_order_id: string | null
          status: string
          stock_issue_ref: string | null
          subtotal: number
          total_amount: number | null
          vehicle_number: string | null
          voided_on: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          discount?: number
          driver_name?: string | null
          due_date: string
          external_order_reference?: string | null
          id?: string
          invoice_date: string
          invoice_number: string
          notes?: string | null
          sales_order_id?: string | null
          status?: string
          stock_issue_ref?: string | null
          subtotal?: number
          total_amount?: never
          vehicle_number?: string | null
          voided_on?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          discount?: number
          driver_name?: string | null
          due_date?: string
          external_order_reference?: string | null
          id?: string
          invoice_date?: string
          invoice_number?: string
          notes?: string | null
          sales_order_id?: string | null
          status?: string
          stock_issue_ref?: string | null
          subtotal?: number
          total_amount?: never
          vehicle_number?: string | null
          voided_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoices_sales_order_id_fkey"
            columns: ["sales_order_id"]
            isOneToOne: false
            referencedRelation: "sales_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_order_lines: {
        Row: {
          external_order_reference: string | null
          id: string
          item_id: string
          quantity: number
          sales_order_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          external_order_reference?: string | null
          id?: string
          item_id: string
          quantity: number
          sales_order_id: string
          unit_price: number
        }
        Update: {
          external_order_reference?: string | null
          id?: string
          item_id?: string
          quantity?: number
          sales_order_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "sales_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_order_lines_sales_order_id_fkey"
            columns: ["sales_order_id"]
            isOneToOne: false
            referencedRelation: "sales_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_orders: {
        Row: {
          cancelled_on: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          delivery_date: string | null
          id: string
          notes: string | null
          number: string
          order_date: string
        }
        ComputedFields: never
        Insert: {
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          delivery_date?: string | null
          id?: string
          notes?: string | null
          number: string
          order_date: string
        }
        Update: {
          cancelled_on?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          delivery_date?: string | null
          id?: string
          notes?: string | null
          number?: string
          order_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_price_note_lines: {
        Row: {
          line_no: number
          sales_price_note_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          line_no: number
          sales_price_note_id: string
          unit_price: number
        }
        Update: {
          line_no?: number
          sales_price_note_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_price_note_lines_sales_price_note_id_fkey"
            columns: ["sales_price_note_id"]
            isOneToOne: false
            referencedRelation: "sales_price_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_price_notes: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          discount: number
          id: string
          note_date: string
          number: string
          reason: string
          sales_invoice_id: string
          voids_invoice: boolean
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          discount?: number
          id?: string
          note_date: string
          number: string
          reason: string
          sales_invoice_id: string
          voids_invoice?: boolean
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          discount?: number
          id?: string
          note_date?: string
          number?: string
          reason?: string
          sales_invoice_id?: string
          voids_invoice?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "sales_price_notes_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_balances"
            referencedColumns: ["sales_invoice_id"]
          },
          {
            foreignKeyName: "sales_price_notes_sales_invoice_id_fkey"
            columns: ["sales_invoice_id"]
            isOneToOne: false
            referencedRelation: "sales_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_returns: {
        Row: {
          condition: string | null
          created_at: string
          created_by: string | null
          credit: number
          customer_id: string
          id: string
          item_id: string
          manual_rate: number | null
          manual_reference: string | null
          number: string
          quantity: number
          reason: string
          recovered_cost: number
          return_date: string
          reversal_number: string | null
          reversed_on: string | null
          sales_invoice_line_id: string | null
        }
        ComputedFields: never
        Insert: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          credit: number
          customer_id: string
          id?: string
          item_id: string
          manual_rate?: number | null
          manual_reference?: string | null
          number: string
          quantity: number
          reason: string
          recovered_cost?: number
          return_date: string
          reversal_number?: string | null
          reversed_on?: string | null
          sales_invoice_line_id?: string | null
        }
        Update: {
          condition?: string | null
          created_at?: string
          created_by?: string | null
          credit?: number
          customer_id?: string
          id?: string
          item_id?: string
          manual_rate?: number | null
          manual_reference?: string | null
          number?: string
          quantity?: number
          reason?: string
          recovered_cost?: number
          return_date?: string
          reversal_number?: string | null
          reversed_on?: string | null
          sales_invoice_line_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_returns_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_returns_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "sales_returns_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_sales_invoice_line_id_fkey"
            columns: ["sales_invoice_line_id"]
            isOneToOne: false
            referencedRelation: "sales_invoice_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          active: boolean
          created_at: string
          email: string
          full_name: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          full_name: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          full_name?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          bom_id: string | null
          cost_assembly: number
          cost_materials: number
          cost_overhead: number
          cost_scrap: number
          cost_source_movement_id: string | null
          cost_unclassified: number
          cost_winding: number
          created_at: string
          created_by: string | null
          direction: Database["public"]["Enums"]["stock_direction"]
          id: string
          item_id: string
          lot: string | null
          movement_date: string
          notes: string
          production_run_id: string | null
          quantity: number
          reverses_movement_id: string | null
          signed_qty: number | null
          signed_value_paise: number | null
          source_id: string | null
          source_ref: string
          source_type: Database["public"]["Enums"]["movement_source"]
          total_value_paise: number | null
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          bom_id?: string | null
          cost_assembly?: number
          cost_materials?: number
          cost_overhead?: number
          cost_scrap?: number
          cost_source_movement_id?: string | null
          cost_unclassified?: number
          cost_winding?: number
          created_at?: string
          created_by?: string | null
          direction: Database["public"]["Enums"]["stock_direction"]
          id?: string
          item_id: string
          lot?: string | null
          movement_date: string
          notes?: string
          production_run_id?: string | null
          quantity: number
          reverses_movement_id?: string | null
          signed_qty?: never
          signed_value_paise?: never
          source_id?: string | null
          source_ref: string
          source_type: Database["public"]["Enums"]["movement_source"]
          total_value_paise?: never
          unit: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Update: {
          bom_id?: string | null
          cost_assembly?: number
          cost_materials?: number
          cost_overhead?: number
          cost_scrap?: number
          cost_source_movement_id?: string | null
          cost_unclassified?: number
          cost_winding?: number
          created_at?: string
          created_by?: string | null
          direction?: Database["public"]["Enums"]["stock_direction"]
          id?: string
          item_id?: string
          lot?: string | null
          movement_date?: string
          notes?: string
          production_run_id?: string | null
          quantity?: number
          reverses_movement_id?: string | null
          signed_qty?: never
          signed_value_paise?: never
          source_id?: string | null
          source_ref?: string
          source_type?: Database["public"]["Enums"]["movement_source"]
          total_value_paise?: never
          unit?: Database["public"]["Enums"]["base_unit"]
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_cost_source_movement_id_fkey"
            columns: ["cost_source_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: false
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_reverses_movement_id_fkey"
            columns: ["reverses_movement_id"]
            isOneToOne: true
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          bank_account_title: string | null
          bank_name: string | null
          city: string
          cnic: string | null
          code: string
          contact_person: string | null
          created_at: string
          email: string | null
          iban: string | null
          id: string
          mobile: string | null
          name: string
          notes: string | null
          ntn: string | null
          payment_terms_days: number
          phone: string
          province: string | null
          specialty: string
          status: Database["public"]["Enums"]["record_status"]
          strn: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          bank_account_title?: string | null
          bank_name?: string | null
          city?: string
          cnic?: string | null
          code: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          iban?: string | null
          id?: string
          mobile?: string | null
          name: string
          notes?: string | null
          ntn?: string | null
          payment_terms_days?: number
          phone?: string
          province?: string | null
          specialty?: string
          status?: Database["public"]["Enums"]["record_status"]
          strn?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          bank_account_title?: string | null
          bank_name?: string | null
          city?: string
          cnic?: string | null
          code?: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          iban?: string | null
          id?: string
          mobile?: string | null
          name?: string
          notes?: string | null
          ntn?: string | null
          payment_terms_days?: number
          phone?: string
          province?: string | null
          specialty?: string
          status?: Database["public"]["Enums"]["record_status"]
          strn?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      theka_exceptions: {
        Row: {
          created_at: string
          crew_id: string
          description: string
          id: string
          production_run_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          crew_id: string
          description: string
          id?: string
          production_run_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          type: string
        }
        Update: {
          created_at?: string
          crew_id?: string
          description?: string
          id?: string
          production_run_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "theka_exceptions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theka_exceptions_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: false
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      theka_line_runs: {
        Row: {
          production_run_id: string
          theka_line_id: string
        }
        ComputedFields: never
        Insert: {
          production_run_id: string
          theka_line_id: string
        }
        Update: {
          production_run_id?: string
          theka_line_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "theka_line_runs_production_run_id_fkey"
            columns: ["production_run_id"]
            isOneToOne: true
            referencedRelation: "production_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theka_line_runs_theka_line_id_fkey"
            columns: ["theka_line_id"]
            isOneToOne: false
            referencedRelation: "theka_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      theka_line_splits: {
        Row: {
          employee_id: string
          gross_share: number
          net_share: number
          split_pct: number
          theka_line_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          gross_share: number
          net_share: number
          split_pct: number
          theka_line_id: string
        }
        Update: {
          employee_id?: string
          gross_share?: number
          net_share?: number
          split_pct?: number
          theka_line_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "theka_line_splits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theka_line_splits_theka_line_id_fkey"
            columns: ["theka_line_id"]
            isOneToOne: false
            referencedRelation: "theka_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      theka_lines: {
        Row: {
          adjustment_baseline: number | null
          adjustment_journal_ref: string | null
          adjustment_reason: string | null
          adjustments: number
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          approved_units: number
          created_at: string
          crew_id: string
          gross_earnings: number
          id: string
          net_pay: number | null
          operation: string
          paid_on: string | null
          pay_date: string
          payment_ref: string | null
          payment_status: string
          rate: number
          reopen_reason: string | null
        }
        ComputedFields: never
        Insert: {
          adjustment_baseline?: number | null
          adjustment_journal_ref?: string | null
          adjustment_reason?: string | null
          adjustments?: number
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_units?: number
          created_at?: string
          crew_id: string
          gross_earnings?: number
          id?: string
          net_pay?: never
          operation: string
          paid_on?: string | null
          pay_date: string
          payment_ref?: string | null
          payment_status?: string
          rate: number
          reopen_reason?: string | null
        }
        Update: {
          adjustment_baseline?: number | null
          adjustment_journal_ref?: string | null
          adjustment_reason?: string | null
          adjustments?: number
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_units?: number
          created_at?: string
          crew_id?: string
          gross_earnings?: number
          id?: string
          net_pay?: never
          operation?: string
          paid_on?: string | null
          pay_date?: string
          payment_ref?: string | null
          payment_status?: string
          rate?: number
          reopen_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "theka_lines_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
        ]
      }
      work_shifts: {
        Row: {
          end_time: string
          id: string
          name: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          end_time: string
          id?: string
          name: string
          start_time: string
        }
        Update: {
          end_time?: string
          id?: string
          name?: string
          start_time?: string
        }
        Relationships: []
      }
    }
    Views: {
      account_balances: {
        Row: {
          balance: number | null
          category_id: string | null
          code: string | null
          credit_total: number | null
          debit_total: number | null
          liquidity: string | null
          name: string | null
          type: Database["public"]["Enums"]["account_type"] | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "accounts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "account_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_balances: {
        Row: {
          balance: number | null
          code: string | null
          credit_limit: number | null
          customer_id: string | null
          name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number | null
          category: string | null
          description: string | null
          entry_date: string | null
          entry_no: string | null
          is_reversal: boolean | null
          journal_entry_id: string | null
          voucher_no: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      item_stock: {
        Row: {
          avg_unit_cost: number | null
          base_unit: Database["public"]["Enums"]["base_unit"] | null
          item_id: string | null
          name: string | null
          on_hand: number | null
          reorder_level: number | null
          role: Database["public"]["Enums"]["item_role"] | null
          sku: string | null
          value_paise: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      purchase_invoice_balances: {
        Row: {
          balance_due: number | null
          due_date: string | null
          invoice_date: string | null
          invoice_number: string | null
          paid: number | null
          payment_status: string | null
          purchase_invoice_id: string | null
          return_credits: number | null
          supplier_id: string | null
          total_amount: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier_balances"
            referencedColumns: ["supplier_id"]
          },
          {
            foreignKeyName: "purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_line_progress: {
        Row: {
          item_id: string | null
          ordered_qty: number | null
          purchase_order_id: string | null
          purchase_order_line_id: string | null
          received_qty: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "purchase_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_stock"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "purchase_order_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_lines_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_invoice_balances: {
        Row: {
          balance_due: number | null
          customer_id: string | null
          due_date: string | null
          invoice_date: string | null
          invoice_number: string | null
          price_adjustments: number | null
          received: number | null
          refunded: number | null
          return_credits: number | null
          sales_invoice_id: string | null
          total_amount: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_balances: {
        Row: {
          balance: number | null
          code: string | null
          name: string | null
          supplier_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      commit_erp_changes: {
        Args: { p_base: number; p_changes: Json }
        Returns: number
      }
      erp_snapshot: {
        Args: { p_since?: number }
        Returns: Json
      }
      next_document_number: {
        Args: { p_date?: string; p_prefix: string }
        Returns: string
      }
      post_journal_entry: {
        Args: { p_entry: Json; p_lines: Json }
        Returns: string
      }
      uuid_v7: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      account_type:
        | "Asset"
        | "Liability"
        | "Equity"
        | "Revenue"
        | "COGS"
        | "Expense"
      app_role:
        | "owner_admin"
        | "production_supervisor"
        | "accounts_officer"
        | "dispatch_clerk"
      attendance_code: "P" | "A" | "H" | "L" | "OT"
      base_unit: "kg" | "pcs" | "unit" | "set" | "m" | "L"
      dispatch_status: "ready_to_ship" | "dispatched" | "delivered"
      earning_method:
        | "monthly_salary"
        | "daily_wage"
        | "fixed_weekly"
        | "theka_piece_rate"
      item_kind:
        | "fan"
        | "motor"
        | "wire"
        | "component"
        | "consumable"
        | "packaging"
        | "scrap"
      item_role:
        | "raw_material"
        | "subassembly"
        | "finished_good"
        | "recoverable_scrap"
      journal_category:
        | "opening"
        | "sales"
        | "cogs"
        | "production"
        | "purchasing"
        | "payroll"
        | "expense"
        | "receipt"
        | "payment"
        | "adjustment"
      movement_source:
        | "opening_balance"
        | "goods_receipt"
        | "purchase_return"
        | "motor_winding"
        | "fan_assembly"
        | "sales_invoice"
        | "sales_return"
        | "quality_hold"
        | "quality_release"
        | "scrap_adjustment"
        | "stock_adjustment"
      party_side: "ar" | "ap"
      pay_schedule: "monthly" | "weekly_thursday" | "bi_weekly"
      payment_method: "Cash" | "Bank Transfer" | "Cheque"
      production_stage: "winding" | "assembly"
      production_status: "draft" | "pending_approval" | "posted" | "reversed"
      record_status: "active" | "inactive" | "draft"
      stock_direction: "in" | "out"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_type: [
        "Asset",
        "Liability",
        "Equity",
        "Revenue",
        "COGS",
        "Expense",
      ],
      app_role: [
        "owner_admin",
        "production_supervisor",
        "accounts_officer",
        "dispatch_clerk",
      ],
      attendance_code: ["P", "A", "H", "L", "OT"],
      base_unit: ["kg", "pcs", "unit", "set", "m", "L"],
      dispatch_status: ["ready_to_ship", "dispatched", "delivered"],
      earning_method: [
        "monthly_salary",
        "daily_wage",
        "fixed_weekly",
        "theka_piece_rate",
      ],
      item_kind: [
        "fan",
        "motor",
        "wire",
        "component",
        "consumable",
        "packaging",
        "scrap",
      ],
      item_role: [
        "raw_material",
        "subassembly",
        "finished_good",
        "recoverable_scrap",
      ],
      journal_category: [
        "opening",
        "sales",
        "cogs",
        "production",
        "purchasing",
        "payroll",
        "expense",
        "receipt",
        "payment",
        "adjustment",
      ],
      movement_source: [
        "opening_balance",
        "goods_receipt",
        "purchase_return",
        "motor_winding",
        "fan_assembly",
        "sales_invoice",
        "sales_return",
        "quality_hold",
        "quality_release",
        "scrap_adjustment",
        "stock_adjustment",
      ],
      party_side: ["ar", "ap"],
      pay_schedule: ["monthly", "weekly_thursday", "bi_weekly"],
      payment_method: ["Cash", "Bank Transfer", "Cheque"],
      production_stage: ["winding", "assembly"],
      production_status: ["draft", "pending_approval", "posted", "reversed"],
      record_status: ["active", "inactive", "draft"],
      stock_direction: ["in", "out"],
    },
  },
} as const
