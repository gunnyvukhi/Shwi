import os
import sys
from flask import Flask, jsonify
from flask_cors import CORS
import pymysql
from sqlalchemy import text, inspect

from config import Config
from models import db
from routes.auth import auth_bp
from routes.user import user_bp

def ensure_mysql_db_exists(config_obj):
    """Ensure the target MySQL database exists before Flask SQLAlchemy connects to it."""
    try:
        connection = pymysql.connect(
            host=config_obj.MYSQL_HOST,
            port=config_obj.MYSQL_PORT,
            user=config_obj.MYSQL_USER,
            password=config_obj.MYSQL_PASSWORD
        )
        safe_db_name = config_obj.MYSQL_DB.replace('`', '``')
        with connection.cursor() as cursor:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{safe_db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        connection.close()
        print(f"[MySQL] Verified database '{config_obj.MYSQL_DB}' exists on MySQL server.")
        return True
    except Exception as e:
        print(f"[MySQL Notice] Could not connect to MySQL server ({e}).")
        print(f"[MySQL Notice] Please set MYSQL_PASSWORD in 'd:\\Shwi\\api\\.env' if your MySQL root account requires a password.")
        return False

def init_database(app):
    """Ensure all tables defined in models.py exist in the database."""
    with app.app_context():
        db.create_all()
        inspector = inspect(db.engine)
        existing_tables = set(inspector.get_table_names())
        for table_name in ('workout_plan_detail_ex', 'workout_log_details'):
            if table_name in existing_tables:
                col_names = {c['name'] for c in inspector.get_columns(table_name)}
                if 'rest_seconds' not in col_names:
                    db.session.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN rest_seconds INTEGER NOT NULL DEFAULT 90")
                    )
                    db.session.commit()
        print("[DB Status] Verified all tables exist in database according to models.py.")

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    # Enable CORS for React frontend
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # Check target MySQL database status
    mysql_ready = ensure_mysql_db_exists(Config)

    if not mysql_ready:
        print("[DB Fallback] Falling back to SQLite database ('gym_auth.db') so the application functions seamlessly.")
        db_path = os.path.join(os.path.dirname(__file__), 'gym_auth.db')
        app.config['SQLALCHEMY_DATABASE_URI'] = f"sqlite:///{db_path}"

    db.init_app(app)

    # Register Blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(user_bp)

    @app.route('/api/health', methods=['GET'])
    def health():
        return jsonify({
            'status': 'healthy',
            'service': 'Shwi Gym Auth API',
            'database': 'mysql' if mysql_ready else 'sqlite'
        }), 200

    init_database(app)

    return app

if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=5000, debug=True)
