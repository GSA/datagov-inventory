from validation_common import create_runtime_engine

from postgresql_audit import versioning_manager
from sqlalchemy import Column, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session, configure_mappers, declarative_base

Base = declarative_base()
versioning_manager.init(Base)


class Dataset(Base):
    __tablename__ = "audit_test_dataset"
    __versioned__ = {}

    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    metadata_json = Column(JSONB, nullable=False)


configure_mappers()

engine = create_runtime_engine()

Activity = versioning_manager.activity_cls
Transaction = versioning_manager.transaction_cls

versioning_manager.values = {
    "actor_id": "inventory-test-user"
}

try:
    with Session(engine) as session:
        dataset = Dataset(
            title="ORM actor attribution test",
            metadata_json={"keyword": ["actor-test"]},
        )

        session.add(dataset)
        session.flush()

        activity = (
            session.query(Activity)
            .filter(Activity.table_name == Dataset.__tablename__)
            .filter(Activity.verb == "insert")
            .filter(Activity.changed_data["id"].as_integer() == dataset.id)
            .order_by(Activity.id.desc())
            .first()
        )

        assert activity is not None, (
            "No audit activity was captured for the inserted dataset."
        )

        assert activity.transaction_id is not None, (
            "Audit activity is missing its transaction ID."
        )

        transaction = session.get(
            Transaction, activity.transaction_id
        )

        assert transaction is not None, (
            "No transaction record found for the audit activity."
        )

        print("Activity ID:", activity.id)
        print("Operation:", activity.verb)
        print("Transaction ID:", activity.transaction_id)
        print("Actor ID:", transaction.actor_id)
        print("Changed data:", activity.changed_data)

        assert activity.verb == "insert"
        assert activity.transaction_id is not None
        assert transaction.actor_id == "inventory-test-user"
        assert activity.changed_data["id"] == dataset.id

        print("\nPASS: ORM actor attribution successful.")

        session.rollback()

finally:
    versioning_manager.values = {}
    engine.dispose()
