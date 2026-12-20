export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      frames: {
        Row: {
          id: string;
          created_at: string;
          reference_code: string;
          image_url: string;
          category: string;
          subcategory: string | null;
          quantity: number;
          gender: string | null;
          colors: Json;
          description: string | null;
          is_featured: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          reference_code: string;
          image_url: string;
          category: string;
          subcategory?: string | null;
          quantity?: number;
          gender?: string | null;
          colors?: Json;
          description?: string | null;
          is_featured?: boolean;
          updated_at?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          reference_code?: string;
          image_url?: string;
          category?: string;
          subcategory?: string | null;
          quantity?: number;
          gender?: string | null;
          colors?: Json;
          description?: string | null;
          is_featured?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      store_settings: {
        Row: {
          id: string;
          store_name: string;
          whatsapp_number: string;
          hero_title: string;
          hero_subtitle: string;
          cloudinary_cloud_name: string | null;
          cloudinary_upload_preset: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_name?: string;
          whatsapp_number?: string;
          hero_title?: string;
          hero_subtitle?: string;
          cloudinary_cloud_name?: string | null;
          cloudinary_upload_preset?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_name?: string;
          whatsapp_number?: string;
          hero_title?: string;
          hero_subtitle?: string;
          cloudinary_cloud_name?: string | null;
          cloudinary_upload_preset?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          created_at: string;
          order_code: string;
          customer_name: string;
          store_name: string | null;
          customer_phone: string | null;
          notes: string | null;
          items: Json;
          total_models: number;
          total_pieces: number;
          status: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          order_code: string;
          customer_name: string;
          store_name?: string | null;
          customer_phone?: string | null;
          notes?: string | null;
          items?: Json;
          total_models?: number;
          total_pieces?: number;
          status?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          order_code?: string;
          customer_name?: string;
          store_name?: string | null;
          customer_phone?: string | null;
          notes?: string | null;
          items?: Json;
          total_models?: number;
          total_pieces?: number;
          status?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}